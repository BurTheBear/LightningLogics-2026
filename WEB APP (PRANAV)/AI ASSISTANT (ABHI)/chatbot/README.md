# Pyro Assistant chatbot

A small web chatbot that answers questions about PyroBot. It runs on Claude through
the Anthropic API, with a Python (Flask) server. The facts it answers from come from
the PyroBot demo video and the repo README (see `knowledge/pyrobot.md`).

The main web app is a static site, so it can't run this server itself. Run this
next to it for now; the dashboard's assistant chat can call it later.

## Run it

```bash
pip install -r requirements.txt
export ANTHROPIC_API_KEY=your-key-here   # or put it in a .env you never commit
python app.py
```

Then open http://localhost:5000.

## Teaching it more

Put `.md` or `.txt` files in `knowledge/` and restart the server. Their contents
go into the bot's instructions, and it answers from them. Edit `BASE_PROMPT` in
`app.py` to change its personality or rules.
