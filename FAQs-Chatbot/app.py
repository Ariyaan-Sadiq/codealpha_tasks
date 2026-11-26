import os
from pathlib import Path

from flask import Flask, jsonify, render_template, request

from chatbot import FAQBot

BASE = Path(__file__).parent
app = Flask(__name__)
bot = FAQBot(BASE / "faqs.json")


@app.get("/")
def index():
    return render_template("index.html")


@app.post("/chat")
def chat():
    message = (request.get_json(silent=True) or {}).get("message", "").strip()
    if not message:
        return jsonify(error="Empty message"), 400
    return jsonify(bot.ask(message[:500]))


@app.get("/health")
def health():
    return {"status": "ok"}


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    app.run(host="0.0.0.0", port=port)
