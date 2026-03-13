// State
let conversationHistory = [];
let isStreaming = false;

// DOM elements
const chatArea = document.getElementById('chatArea');
const messageInput = document.getElementById('messageInput');
const sendBtn = document.getElementById('sendBtn');
const clearBtn = document.getElementById('clearBtn');

// Initialize
document.addEventListener('DOMContentLoaded', () => {
  messageInput.focus();
  autoResizeTextarea();
});

// Auto-resize textarea
function autoResizeTextarea() {
  messageInput.addEventListener('input', () => {
    messageInput.style.height = 'auto';
    messageInput.style.height = Math.min(messageInput.scrollHeight, 100) + 'px';
  });
}

// Send message on Enter (Shift+Enter for newline)
messageInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    if (!isStreaming) sendMessage();
  }
});

sendBtn.addEventListener('click', () => {
  if (!isStreaming) sendMessage();
});

clearBtn.addEventListener('click', clearConversation);

// Topic chips
document.querySelectorAll('.topic-chip').forEach((chip) => {
  chip.addEventListener('click', async () => {
    const topic = chip.dataset.topic;
    try {
      const res = await fetch(`/api/topic-starter/${topic}`);
      const data = await res.json();
      messageInput.value = data.message;
      messageInput.style.height = 'auto';
      messageInput.style.height = Math.min(messageInput.scrollHeight, 100) + 'px';
      messageInput.focus();
    } catch (err) {
      console.error('Failed to get topic starter:', err);
    }
  });
});

// Clear conversation
function clearConversation() {
  conversationHistory = [];
  chatArea.innerHTML = `
    <div class="welcome" id="welcomeMsg">
      <div class="welcome-emoji">🗣️</div>
      <h2>Welcome to English Practice!</h2>
      <p>Chat with Emma, your AI English tutor. Practice naturally and get friendly grammar tips!</p>
      <div class="welcome-hint">
        💡 Pick a topic above to get started, or<br>just type a message in English below!
      </div>
    </div>
  `;
}

// Main send function
async function sendMessage() {
  const text = messageInput.value.trim();
  if (!text) return;

  // Remove welcome message
  const welcome = document.getElementById('welcomeMsg');
  if (welcome) welcome.remove();

  // Add to history
  conversationHistory.push({ role: 'user', content: text });

  // Render user message
  appendMessage('user', text);

  // Clear input
  messageInput.value = '';
  messageInput.style.height = 'auto';

  // Show typing indicator
  const typingEl = showTyping();

  // Disable input
  setStreaming(true);

  try {
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: conversationHistory }),
    });

    if (!response.ok) {
      throw new Error(`HTTP error ${response.status}`);
    }

    // Remove typing indicator
    typingEl.remove();

    // Create AI message element
    const { wrapper, convTextEl, tipsEl } = createAIMessageElements();

    // Stream the response
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let fullText = '';
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || ''; // Keep incomplete line in buffer

      for (const line of lines) {
        if (!line.startsWith('data: ')) continue;
        const data = line.slice(6).trim();

        if (data === '[DONE]') break;
        if (!data) continue;

        try {
          const parsed = JSON.parse(data);
          if (parsed.error) {
            throw new Error(parsed.error);
          }
          fullText += parsed.text;
          renderAIMessage(fullText, convTextEl, tipsEl);
          scrollToBottom();
        } catch (parseErr) {
          if (parseErr.message.startsWith('{')) {
            console.error('Parse error:', parseErr);
          }
        }
      }
    }

    // Remove streaming cursor
    removeCursor(convTextEl);
    removeCursor(tipsEl);

    // Add timestamp
    const timeEl = document.createElement('div');
    timeEl.className = 'message-time';
    timeEl.textContent = formatTime(new Date());
    wrapper.querySelector('.message-bubble').appendChild(timeEl);

    // Add to history (store plain text)
    conversationHistory.push({ role: 'assistant', content: fullText });

    scrollToBottom();
  } catch (err) {
    typingEl?.remove();
    showError('接続エラーが発生しました。もう一度お試しください。');
    console.error('Chat error:', err);
    // Remove failed user message from history
    conversationHistory.pop();
  } finally {
    setStreaming(false);
    messageInput.focus();
  }
}

// Render streaming AI message (parse conv text and tips)
function renderAIMessage(fullText, convTextEl, tipsEl) {
  const separatorIdx = fullText.indexOf('---');

  if (separatorIdx === -1) {
    // No tips yet, show all as conversation text
    convTextEl.innerHTML = escapeHtml(fullText.trimEnd()) + '<span class="cursor"></span>';
    tipsEl.style.display = 'none';
  } else {
    const convPart = fullText.slice(0, separatorIdx).trimEnd();
    const tipsPart = fullText.slice(separatorIdx + 3).trimStart();

    convTextEl.innerHTML = escapeHtml(convPart);

    if (tipsPart) {
      tipsEl.style.display = 'block';
      // Remove "💡 Language Tips:" header if present, render as content
      const headerMatch = tipsPart.match(/^💡 Language Tips:\s*/);
      const tipsContent = headerMatch
        ? tipsPart.slice(headerMatch[0].length)
        : tipsPart;

      tipsEl.querySelector('.tips-header').textContent = '💡 Language Tips:';
      tipsEl.querySelector('.tips-content').innerHTML =
        escapeHtml(tipsContent.trimEnd()) + '<span class="cursor"></span>';
    } else {
      tipsEl.style.display = 'none';
    }
  }
}

// Append user message
function appendMessage(role, text) {
  const wrapper = document.createElement('div');
  wrapper.className = `message-wrapper ${role}`;

  const avatarEl = document.createElement('div');
  avatarEl.className = 'msg-avatar';
  avatarEl.textContent = role === 'user' ? '👤' : '🤖';

  const bubbleEl = document.createElement('div');
  bubbleEl.className = 'message-bubble';

  const contentEl = document.createElement('div');
  contentEl.className = 'message-content';

  const textEl = document.createElement('div');
  textEl.className = 'conv-text';
  textEl.textContent = text;

  contentEl.appendChild(textEl);
  bubbleEl.appendChild(contentEl);

  const timeEl = document.createElement('div');
  timeEl.className = 'message-time';
  timeEl.textContent = formatTime(new Date());
  bubbleEl.appendChild(timeEl);

  wrapper.appendChild(avatarEl);
  wrapper.appendChild(bubbleEl);
  chatArea.appendChild(wrapper);

  scrollToBottom();
  return wrapper;
}

// Create AI message elements for streaming
function createAIMessageElements() {
  const wrapper = document.createElement('div');
  wrapper.className = 'message-wrapper assistant';

  const avatarEl = document.createElement('div');
  avatarEl.className = 'msg-avatar';
  avatarEl.textContent = '🤖';

  const bubbleEl = document.createElement('div');
  bubbleEl.className = 'message-bubble';

  const contentEl = document.createElement('div');
  contentEl.className = 'message-content';

  const convTextEl = document.createElement('div');
  convTextEl.className = 'conv-text';
  convTextEl.innerHTML = '<span class="cursor"></span>';

  const tipsEl = document.createElement('div');
  tipsEl.className = 'tips-section';
  tipsEl.style.display = 'none';
  tipsEl.innerHTML = `
    <div class="tips-header">💡 Language Tips:</div>
    <div class="tips-content"></div>
  `;

  contentEl.appendChild(convTextEl);
  contentEl.appendChild(tipsEl);
  bubbleEl.appendChild(contentEl);
  wrapper.appendChild(avatarEl);
  wrapper.appendChild(bubbleEl);
  chatArea.appendChild(wrapper);

  scrollToBottom();
  return { wrapper, convTextEl, tipsEl };
}

// Show typing indicator
function showTyping() {
  const wrapper = document.createElement('div');
  wrapper.className = 'message-wrapper assistant';

  const avatarEl = document.createElement('div');
  avatarEl.className = 'msg-avatar';
  avatarEl.textContent = '🤖';

  const indicator = document.createElement('div');
  indicator.className = 'typing-indicator';
  indicator.innerHTML = `
    <div class="typing-dot"></div>
    <div class="typing-dot"></div>
    <div class="typing-dot"></div>
  `;

  wrapper.appendChild(avatarEl);
  wrapper.appendChild(indicator);
  chatArea.appendChild(wrapper);
  scrollToBottom();
  return wrapper;
}

// Show error message
function showError(message) {
  const errorEl = document.createElement('div');
  errorEl.style.cssText = `
    text-align: center;
    padding: 0.75rem 1rem;
    background: #FEF2F2;
    border: 1px solid #FECACA;
    border-radius: 0.75rem;
    color: #DC2626;
    font-size: 0.875rem;
    margin: 0.5rem 0;
  `;
  errorEl.textContent = `⚠️ ${message}`;
  chatArea.appendChild(errorEl);
  scrollToBottom();
}

// Helpers
function removeCursor(el) {
  if (!el) return;
  el.querySelectorAll('.cursor').forEach((c) => c.remove());
}

function setStreaming(streaming) {
  isStreaming = streaming;
  sendBtn.disabled = streaming;
  messageInput.disabled = streaming;
  sendBtn.innerHTML = streaming
    ? `<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="12" r="3"/></svg>`
    : `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"/></svg>`;
}

function scrollToBottom() {
  chatArea.scrollTop = chatArea.scrollHeight;
}

function formatTime(date) {
  return date.toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' });
}

function escapeHtml(text) {
  const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' };
  return text.replace(/[&<>"']/g, (m) => map[m]);
}
