"""LightningLogics help chatbot: a small Flask server that streams Claude replies."""

import json
from pathlib import Path

import anthropic
from flask import Flask, Response, request, send_from_directory

BASE = Path(__file__).parent
KNOWLEDGE_DIR = BASE / "knowledge"
MODEL = "claude-opus-5-5"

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
client = anthropic.Anthropic()
app = Flask(__name__, static_folder="static")


@app.get("/")
def index():
    return send_from_directory(app.static_folder, "index.html")


@app.post("/api/chat")
def chat():
    history = request.get_json(force=True).get("messages", [])
    messages = [
        {"role": m["role"], "content": str(m["content"])}
        for m in history
        if m.get("role") in {"user", "assistant"} and m.get("content")
    ]
    if not messages or messages[-1]["role"] != "user":
        return {"error": "Last message must be from the user."}, 400

    def generate():
        try:
            with client.beta.messages.stream(
                model=MODEL,
                max_tokens=16000,
                betas=["server-side-fallback-2026-07-01"],
                fallbacks="default",
                output_config={"effort": "low"},
                system=[{"type": "text", "text": SYSTEM_PROMPT,
                         "cache_control": {"type": "ephemeral"}}],
                messages=messages,
            ) as stream:
                for text in stream.text_stream:
                    yield f"data: {json.dumps({'text': text})}\n\n"
                final = stream.get_final_message()
            if final.stop_reason == "refusal":
                yield f"data: {json.dumps({'text': 'Sorry, I can not help with that one.'})}\n\n"
        except anthropic.RateLimitError:
            yield f"data: {json.dumps({'error': 'Too many requests, try again in a moment.'})}\n\n"
        except anthropic.APIStatusError as e:
            yield f"data: {json.dumps({'error': f'API error ({e.status_code}).'})}\n\n"
        except anthropic.APIConnectionError:
            yield f"data: {json.dumps({'error': 'Could not reach the Claude API.'})}\n\n"
        yield "data: [DONE]\n\n"

    return Response(generate(), mimetype="text/event-stream")


if __name__ == "__main__":
    app.run(debug=True, port=5000)
