# Pyro Assistant chatbot

A small web chatbot that answers questions about PyroBot. The facts it answers
from come from the PyroBot demo video and the repo README (see `knowledge/pyrobot.md`).

It can run on two kinds of AI:

| | Free local model (Ollama) | Claude |
|---|---|---|
| Cost | Free | Pay per message (needs an API key) |
| Internet | Not needed | Needed |
| Answer quality | OK for simple questions, can get details wrong | Much better |
| Needs | A laptop with 8–16 GB of RAM | An Anthropic API key |

It picks automatically: **Claude if `ANTHROPIC_API_KEY` is set, otherwise the
local model.** The chat page shows which one is answering.

The main web app is a static site, so it can't run this server itself. Run this
next to it for now; the dashboard's assistant chat can call it later.

## Set up

```bash
pip install -r requirements.txt
```

## Run it free with a local model

1. Install Ollama from https://ollama.com and open it.
2. Download a small model (about 2 GB, one time):

   ```bash
   ollama pull llama3.2
   ```

3. Start the chatbot:

   ```bash
   python app.py
   ```

4. Open http://localhost:5000.

To try a different model, pull it and set `OLLAMA_MODEL`, for example
`OLLAMA_MODEL=qwen2.5 python app.py`. Bigger models answer better but need more RAM.

**Test it well before a demo.** Small models are much less reliable than Claude,
especially on the safety answers (never water on grease fires, call emergency
services for big fires).

## Run it with Claude

```bash
export ANTHROPIC_API_KEY=your-key-here   # never commit this
python app.py
```

To force a choice, set `CHAT_BACKEND=ollama` or `CHAT_BACKEND=claude`.

## Teaching it more

Put `.md` or `.txt` files in `knowledge/` and restart the server. Their contents
go into the bot's instructions, and it answers from them. Edit `BASE_PROMPT` in
`app.py` to change its personality or rules.
