/* Muse AI Support Widget - standalone embeddable pop-up chat.
 *
 * Usage:
 *   <link rel="stylesheet" href="muse-support-widget.css">
 *   <script src="muse-support-widget.js"></script>
 *   <script>
 *     window.MUSE_SUPPORT_ENDPOINT = "https://YOUR-WORKER-URL/api/chat";
 *   </script>
 *
 * Config (all optional):
 *   window.MUSE_SUPPORT_ENDPOINT - backend URL, default "/api/chat"
 *   window.MUSE_SUPPORT_CONFIG - { agentName, greeting, accent, position }
 *
 * History is kept in localStorage only. No secret is stored here.
 * If no backend answers, the widget shows a clear offline message.
 */

(function () {
  "use strict";

  var ENDPOINT = window.MUSE_SUPPORT_ENDPOINT || "/api/chat";
  var CONFIG = window.MUSE_SUPPORT_CONFIG || {};
  var AGENT_NAME = CONFIG.agentName || "Muse Support";
  var GREETING = CONFIG.greeting || "Hi, I am Muse Support. Ask me anything about Muse AI, or pick a topic below.";
  var ACCENT = CONFIG.accent || "#ff6b1a";
  var STORAGE_KEY = "muse-support-history-v2";
  var STATS_KEY = "muse-support-stats-v2";
  var MAX_LEN = 2000;

  var TOPICS = [
    "Getting started",
    "Pricing",
    "Install the widget",
    "Customize colors",
    "Connect a backend",
    "Report a bug"
  ];

  var EMOJIS = ["😀", "👍", "🙏", "🎉", "💡", "🔥", "❤️", "👋", "✅", "🤔", "🚀", "💬"];

  var state = { messages: [], open: false, expanded: false, search: "" };
  var stats = loadStats();
  var typingTimer = null;
  var typingStart = 0;
  var unread = 0;

  function loadHistory() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      var parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (err) {
      return [];
    }
  }

  function saveHistory() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.messages.slice(-100)));
    } catch (err) { /* storage full or blocked, chat still works in memory */ }
  }

  function loadStats() {
    try {
      var raw = localStorage.getItem(STATS_KEY);
      var parsed = raw ? JSON.parse(raw) : null;
      if (parsed) return parsed;
    } catch (err) { /* fall through */ }
    return { sent: 0, received: 0, totalLatencyMs: 0, thumbsUp: 0, thumbsDown: 0, ratings: [] };
  }

  function saveStats() {
    try {
      localStorage.setItem(STATS_KEY, JSON.stringify(stats));
    } catch (err) { /* ignore */ }
  }

  function escapeHtml(text) {
    return String(text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // Bold formatting: **text** becomes <strong>text</strong>. Applied to AI replies.
  function formatBold(text) {
    var safe = escapeHtml(text);
    return safe.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  }

  function highlight(text, query) {
    if (!query) return formatBold(text);
    var safe = escapeHtml(text);
    var q = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    var re = new RegExp("(" + q + ")", "gi");
    // Highlight first, then bold, so marks survive bold formatting.
    var marked = safe.replace(re, "<mark>$1</mark>");
    return marked.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  }

  function avgLatency() {
    if (!stats.received) return 0;
    return Math.round(stats.totalLatencyMs / stats.received / 100) / 10;
  }

  function avgStars() {
    if (!stats.ratings.length) return 0;
    var sum = stats.ratings.reduce(function (a, b) { return a + b; }, 0);
    return Math.round((sum / stats.ratings.length) * 10) / 10;
  }

  function el(tag, cls, html) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (html !== undefined) node.innerHTML = html;
    return node;
  }

  var root, windowEl, messagesEl, inputEl, counterEl, typingEl, badgeEl, statsEl, searchInputEl, searchCountEl, scrollBtn, emojiPanel, ratingEl, offlineEl;

  function build() {
    root = el("div", "muse-support-root");

    var launcher = el("button", "muse-support-launcher", "💬");
    launcher.type = "button";
    launcher.setAttribute("aria-label", "Open Muse support chat");
    launcher.style.background = ACCENT;
    badgeEl = el("span", "muse-support-badge", "1");
    badgeEl.style.display = "none";
    launcher.appendChild(badgeEl);
    launcher.addEventListener("click", toggleOpen);

    windowEl = el("div", "muse-support-window");
    windowEl.setAttribute("role", "dialog");
    windowEl.setAttribute("aria-label", AGENT_NAME);

    var header = el("div", "muse-support-header");
    header.style.background = ACCENT;
    header.appendChild(el("div", "muse-support-avatar", "M"));
    var title = el("div", "muse-support-title");
    title.appendChild(el("strong", "", escapeHtml(AGENT_NAME)));
    title.appendChild(el("span", "", "Online - replies in a few seconds"));
    header.appendChild(title);

    var statsBtn = el("button", "", "📊");
    statsBtn.type = "button";
    statsBtn.title = "Live stats";
    statsBtn.addEventListener("click", function () { statsEl.classList.toggle("muse-support-show"); });
    var expandBtn = el("button", "", "⤢");
    expandBtn.type = "button";
    expandBtn.title = "Expand window";
    expandBtn.addEventListener("click", function () {
      state.expanded = !state.expanded;
      windowEl.classList.toggle("muse-support-expanded", state.expanded);
    });
    var closeBtn = el("button", "", "✕");
    closeBtn.type = "button";
    closeBtn.title = "Close chat";
    closeBtn.addEventListener("click", toggleOpen);
    header.appendChild(statsBtn);
    header.appendChild(expandBtn);
    header.appendChild(closeBtn);
    windowEl.appendChild(header);

    var search = el("div", "muse-support-search");
    searchInputEl = document.createElement("input");
    searchInputEl.type = "search";
    searchInputEl.placeholder = "Search this conversation";
    searchInputEl.setAttribute("aria-label", "Search this conversation");
    searchInputEl.addEventListener("input", function () {
      state.search = searchInputEl.value.trim();
      renderMessages();
    });
    searchCountEl = el("span", "muse-support-search-count", "");
    search.appendChild(searchInputEl);
    search.appendChild(searchCountEl);
    windowEl.appendChild(search);

    statsEl = el("div", "muse-support-stats", "");
    windowEl.appendChild(statsEl);

    messagesEl = el("div", "muse-support-messages");
    messagesEl.addEventListener("scroll", function () {
      var nearBottom = messagesEl.scrollHeight - messagesEl.scrollTop - messagesEl.clientHeight < 80;
      scrollBtn.classList.toggle("muse-support-show", !nearBottom);
    });
    windowEl.appendChild(messagesEl);

    var chips = el("div", "muse-support-chips");
    TOPICS.forEach(function (topic) {
      var btn = el("button", "", escapeHtml(topic));
      btn.type = "button";
      btn.addEventListener("click", function () { sendMessage(topic); });
      chips.appendChild(btn);
    });
    windowEl.appendChild(chips);

    typingEl = el("div", "muse-support-typing", "");
    windowEl.appendChild(typingEl);

    scrollBtn = el("button", "muse-support-scroll-latest", "↓ Latest");
    scrollBtn.type = "button";
    scrollBtn.addEventListener("click", scrollToLatest);
    windowEl.appendChild(scrollBtn);

    emojiPanel = el("div", "muse-support-emoji-panel");
    EMOJIS.forEach(function (emoji) {
      var btn = el("button", "", emoji);
      btn.type = "button";
      btn.addEventListener("click", function () {
        inputEl.value += emoji;
        updateCounter();
        inputEl.focus();
      });
      emojiPanel.appendChild(btn);
    });
    windowEl.appendChild(emojiPanel);

    var composer = el("div", "muse-support-composer");
    var row = el("div", "muse-support-composer-row");
    var emojiBtn = el("button", "muse-support-ghost", "😀");
    emojiBtn.type = "button";
    emojiBtn.title = "Emoji picker";
    emojiBtn.addEventListener("click", function () { emojiPanel.classList.toggle("muse-support-show"); });
    inputEl = document.createElement("textarea");
    inputEl.rows = 1;
    inputEl.maxLength = MAX_LEN;
    inputEl.placeholder = "Type a message...";
    inputEl.setAttribute("aria-label", "Type a message");
    inputEl.addEventListener("input", function () {
      autoGrow();
      updateCounter();
    });
    inputEl.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        sendMessage(inputEl.value);
      }
    });
    var sendBtn = el("button", "", "Send");
    sendBtn.type = "button";
    sendBtn.addEventListener("click", function () { sendMessage(inputEl.value); });
    row.appendChild(emojiBtn);
    row.appendChild(inputEl);
    row.appendChild(sendBtn);
    composer.appendChild(row);
    counterEl = el("div", "muse-support-counter", "0/2000");
    composer.appendChild(counterEl);
    var tools = el("div", "muse-support-tools");
    var downloadBtn = el("button", "", "⬇ Transcript");
    downloadBtn.type = "button";
    downloadBtn.addEventListener("click", downloadTranscript);
    var endBtn = el("button", "", "End chat");
    endBtn.type = "button";
    endBtn.addEventListener("click", function () { ratingEl.classList.add("muse-support-show"); });
    tools.appendChild(downloadBtn);
    tools.appendChild(endBtn);
    composer.appendChild(tools);
    windowEl.appendChild(composer);

    ratingEl = el("div", "muse-support-rating");
    ratingEl.innerHTML = "<strong>Rate this chat</strong><br>";
    for (var i = 1; i <= 5; i++) {
      (function (value) {
        var star = el("button", "", "★");
        star.type = "button";
        star.setAttribute("aria-label", value + " stars");
        star.addEventListener("click", function () {
          stats.ratings.push(value);
          saveStats();
          renderStats();
          ratingEl.innerHTML = "<strong>Thanks, you rated this chat " + value + " out of 5.</strong>";
        });
        ratingEl.appendChild(star);
      })(i);
    }
    windowEl.appendChild(ratingEl);

    offlineEl = el("div", "muse-support-offline", "Backend not connected. Set window.MUSE_SUPPORT_ENDPOINT to your live Muse backend to get live replies.");
    offlineEl.style.display = "none";
    windowEl.appendChild(offlineEl);

    root.appendChild(launcher);
    root.appendChild(windowEl);
    document.body.appendChild(root);

    state.messages = loadHistory();
    if (!state.messages.length) {
      state.messages.push({ role: "assistant", text: GREETING, time: Date.now() });
      saveHistory();
    }
    renderMessages();
    renderStats();
    updateCounter();
  }

  function autoGrow() {
    inputEl.style.height = "auto";
    inputEl.style.height = Math.min(inputEl.scrollHeight, 120) + "px";
  }

  function updateCounter() {
    counterEl.textContent = inputEl.value.length + "/" + MAX_LEN;
  }

  function scrollToLatest() {
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  function toggleOpen() {
    state.open = !state.open;
    windowEl.classList.toggle("muse-support-open", state.open);
    if (state.open) {
      unread = 0;
      badgeEl.style.display = "none";
      scrollToLatest();
      inputEl.focus();
    }
  }

  function renderStats() {
    statsEl.textContent =
      "Messages: " + (stats.sent + stats.received) +
      "  |  Avg reply: " + avgLatency() + "s" +
      "  |  👍 " + stats.thumbsUp + "  👎 " + stats.thumbsDown +
      "  |  Avg stars: " + (stats.ratings.length ? avgStars() + " / 5" : "no ratings yet");
  }

  function renderMessages() {
    messagesEl.innerHTML = "";
    var query = state.search;
    var matches = 0;
    state.messages.forEach(function (msg, index) {
      if (query && msg.text.toLowerCase().indexOf(query.toLowerCase()) === -1) return;
      if (query) matches++;
      var wrap = el("div", "muse-support-msg muse-support-msg-" + msg.role);
      var bubble = el("div", "muse-support-bubble");
      bubble.innerHTML = msg.role === "assistant" ? highlight(msg.text, query) : escapeHtml(msg.text).replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
      wrap.appendChild(bubble);
      var meta = el("div", "muse-support-meta", new Date(msg.time).toLocaleTimeString());
      if (msg.role === "user") {
        var ticks = el("span", "muse-support-ticks", msg.delivered ? " ✓✓" : " ✓");
        meta.appendChild(ticks);
      }
      wrap.appendChild(meta);
      if (msg.role === "assistant" && index > 0) {
        var fb = el("div", "muse-support-feedback");
        var up = el("button", msg.feedback === "up" ? "muse-support-active" : "", "👍");
        up.type = "button";
        up.addEventListener("click", function () {
          if (msg.feedback !== "up") { stats.thumbsUp++; msg.feedback = "up"; saveStats(); saveHistory(); renderStats(); renderMessages(); }
        });
        var down = el("button", msg.feedback === "down" ? "muse-support-active" : "", "👎");
        down.type = "button";
        down.addEventListener("click", function () {
          if (msg.feedback !== "down") { stats.thumbsDown++; msg.feedback = "down"; saveStats(); saveHistory(); renderStats(); renderMessages(); }
        });
        fb.appendChild(up);
        fb.appendChild(down);
        wrap.appendChild(fb);
      }
      messagesEl.appendChild(wrap);
    });
    searchCountEl.textContent = query ? matches + " match" + (matches === 1 ? "" : "es") : "";
    if (!state.open) return;
    scrollToLatest();
  }

  function addMessage(role, text, delivered) {
    var msg = { role: role, text: text, time: Date.now(), delivered: !!delivered };
    state.messages.push(msg);
    saveHistory();
    renderMessages();
    return msg;
  }

  function startTyping() {
    typingStart = Date.now();
    typingEl.textContent = "Muse is typing... 0s";
    typingTimer = setInterval(function () {
      var secs = Math.floor((Date.now() - typingStart) / 1000);
      typingEl.textContent = "Muse is typing... " + secs + "s";
    }, 1000);
  }

  function stopTyping() {
    if (typingTimer) clearInterval(typingTimer);
    typingTimer = null;
    typingEl.textContent = "";
  }

  function offlineReply() {
    offlineEl.style.display = "block";
    addMessage("assistant", "I am offline right now. The widget backend is not connected yet. Set window.MUSE_SUPPORT_ENDPOINT to your live Muse backend, then try again.");
  }

  function sendMessage(rawText) {
    var text = String(rawText || "").trim();
    if (!text) return;
    if (text.length > MAX_LEN) text = text.slice(0, MAX_LEN);
    inputEl.value = "";
    autoGrow();
    updateCounter();
    emojiPanel.classList.remove("muse-support-show");
    var userMsg = addMessage("user", text, false);
    stats.sent++;
    saveStats();
    renderStats();
    startTyping();

    var history = state.messages.map(function (m) { return { role: m.role, text: m.text }; });
    var started = Date.now();

    fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: text, history: history.slice(-20) })
    })
      .then(function (res) {
        if (!res.ok) throw new Error("Backend returned " + res.status);
        return res.json();
      })
      .then(function (data) {
        stopTyping();
        var latency = Date.now() - started;
        stats.received++;
        stats.totalLatencyMs += latency;
        saveStats();
        renderStats();
        userMsg.delivered = true;
        saveHistory();
        var reply = data && typeof data.reply === "string" && data.reply.trim()
          ? data.reply
          : "Thanks, I got your message.";
        var assistantMsg = addMessage("assistant", reply, true);
        if (!state.open) {
          unread++;
          badgeEl.textContent = String(unread);
          badgeEl.style.display = "block";
        }
        if (data && Array.isArray(data.suggestions) && data.suggestions.length) {
          // Suggestions arrive with the reply; they are shown as chips on next render.
          var chips = document.querySelector(".muse-support-chips");
          if (chips) {
            chips.innerHTML = "";
            data.suggestions.slice(0, 6).forEach(function (topic) {
              var btn = el("button", "", escapeHtml(String(topic)));
              btn.type = "button";
              btn.addEventListener("click", function () { sendMessage(topic); });
              chips.appendChild(btn);
            });
          }
        }
        renderMessages();
      })
      .catch(function (err) {
        stopTyping();
        userMsg.delivered = false;
        saveHistory();
        renderMessages();
        offlineReply();
      });
  }

  function downloadTranscript() {
    var lines = state.messages.map(function (m) {
      return "[" + new Date(m.time).toLocaleString() + "] " + m.role + ": " + m.text;
    });
    var blob = new Blob([lines.join("\n")], { type: "text/plain" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "muse-support-transcript.txt";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  // Public API for the demo page and Widget Lab.
  window.MuseSupportWidget = {
    open: function () { if (!state.open) toggleOpen(); },
    close: function () { if (state.open) toggleOpen(); },
    send: sendMessage,
    getStats: function () {
      return {
        messages: stats.sent + stats.received,
        avgReplySeconds: avgLatency(),
        thumbsUp: stats.thumbsUp,
        thumbsDown: stats.thumbsDown,
        avgStars: avgStars()
      };
    },
    clearHistory: function () {
      state.messages = [{ role: "assistant", text: GREETING, time: Date.now() }];
      saveHistory();
      renderMessages();
    }
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", build);
  } else {
    build();
  }
})();
