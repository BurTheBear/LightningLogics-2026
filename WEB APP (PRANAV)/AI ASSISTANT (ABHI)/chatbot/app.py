"""Pyro Assistant: a small Flask server that streams chatbot replies.

It uses Claude when ANTHROPIC_API_KEY is set, and a free local model through
Ollama when it isn't. Set CHAT_BACKEND=claude or CHAT_BACKEND=ollama to choose.
"""

import json
import os
import urllib.error
import urllib.request
from pathlib import Path

from flask import Flask, Response, request, send_from_directory

BASE = Path(__file__).parent
KNOWLEDGE_DIR = BASE / "knowledge"

CLAUDE_MODEL = "claude-opus-5-5"
OLLAMA_URL = os.environ.get("OLLAMA_URL", "http://localhost:11434").rstrip("/")
OLLAMA_MODEL = os.environ.get("OLLAMA_MODEL", "llama3.2")

BACKEND = os.environ.get("CHAT_BACKEND") or (
    "claude" if os.environ.get("ANTHROPIC_API_KEY") else "ollama"
)

BASE_PROMPT = """You are Pyro Assistant, the help chatbot for PyroBot, a small-kitchen-fire
safety rover built by team LightningLogics. Restaurant staff and visitors come to you for help.
Be friendly, clear, and concise. Answer from the knowledge base below. If it does not cover
the question, say so plainly instead of inventing facts about PyroBot.
Safety first: for any fire that is large or spreading, tell people to get out and call
emergency services right away. Never suggest water on a grease fire."""


def load_knowledge() -> str:
    docs = []
    for path in sorted(KNOWLEDGE_DIR.glob("*")):
        if path.suffix in {".md", ".txt"} and path.name != "README.md":
            docs.append(f'<document name="{path.name}">\n{path.read_text()}\n</document>')
    if not docs:
        return BASE_PROMPT + "\n\n(The knowledge base is currently empty.)"
    return BASE_PROMPT + "\n\n<knowledge_base>\n" + "\n".join(docs) + "\n</knowledge_base>"


SYSTEM_PROMPT = load_knowledge()
app = Flask(__name__, static_folder="static")
_claude_client = None


def sse(payload) -> str:
    return f"data: {json.dumps(payload)}\n\n"


def stream_claude(messages):
    import anthropic

    global _claude_client
    if _claude_client is None:
        _claude_client = anthropic.Anthropic()
    try:
        with _claude_client.beta.messages.stream(
            model=CLAUDE_MODEL,
            max_tokens=16000,
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
            output_config={"effort": "low"},
            system=[{"type": "text", "text": SYSTEM_PROMPT,
                     "cache_control": {"type": "ephemeral"}}],
            messages=messages,
        ) as stream:
            for text in stream.text_stream:
                yield sse({"text": text})
            final = stream.get_final_message()
        if final.stop_reason == "refusal":
            yield sse({"text": "Sorry, I can't help with that one."})
    except anthropic.AuthenticationError:
        yield sse({"error": "The Claude API key was rejected. Check ANTHROPIC_API_KEY."})
    except anthropic.RateLimitError:
        yield sse({"error": "Too many requests, try again in a moment."})
    except anthropic.APIStatusError as e:
        yield sse({"error": f"Claude API error ({e.status_code})."})
    except anthropic.APIConnectionError:
        yield sse({"error": "Could not reach the Claude API."})


def stream_ollama(messages):
    body = json.dumps({
        "model": OLLAMA_MODEL,
        "messages": [{"role": "system", "content": SYSTEM_PROMPT}, *messages],
        "stream": True,
    }).encode()
    req = urllib.request.Request(
        f"{OLLAMA_URL}/api/chat", data=body, headers={"Content-Type": "application/json"}
    )
    try:
        with urllib.request.urlopen(req, timeout=300) as resp:
            for line in resp:
                if not line.strip():
                    continue
                chunk = json.loads(line)
                if chunk.get("error"):
                    yield sse({"error": f"Local model error: {chunk['error']}"})
                    return
                text = chunk.get("message", {}).get("content", "")
                if text:
                    yield sse({"text": text})
                if chunk.get("done"):
                    return
    except urllib.error.HTTPError as e:
        if e.code == 404:
            yield sse({"error": f"Model '{OLLAMA_MODEL}' isn't downloaded. Run: ollama pull {OLLAMA_MODEL}"})
        else:
            yield sse({"error": f"Local model error ({e.code})."})
    except (urllib.error.URLError, ConnectionError, TimeoutError):
        yield sse({"error": "Can't reach the local model. Is Ollama running? (Start the Ollama app or run: ollama serve)"})


@app.get("/")
def index():
    return send_from_directory(app.static_folder, "index.html")


@app.get("/api/status")
def status():
    model = CLAUDE_MODEL if BACKEND == "claude" else OLLAMA_MODEL
    return {"backend": BACKEND, "model": model}


@app.post("/api/chat")
def chat():
    history = (request.get_json(silent=True) or {}).get("messages", [])
    messages = [
        {"role": m["role"], "content": str(m["content"])}
        for m in history
        if isinstance(m, dict) and m.get("role") in {"user", "assistant"} and m.get("content")
    ]
    if not messages or messages[-1]["role"] != "user":
        return {"error": "Last message must be from the user."}, 400

    streamer = stream_claude if BACKEND == "claude" else stream_ollama

    def generate():
        yield from streamer(messages)
        yield "data: [DONE]\n\n"

    return Response(generate(), mimetype="text/event-stream")


if __name__ == "__main__":
    model = CLAUDE_MODEL if BACKEND == "claude" else f"{OLLAMA_MODEL} via Ollama at {OLLAMA_URL}"
    print(f"Pyro Assistant using: {BACKEND} ({model})")
    app.run(debug=True, port=5000)
