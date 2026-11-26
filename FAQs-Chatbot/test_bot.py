from chatbot import FAQBot

bot = FAQBot("faqs.json")
cases = {
    "when are you open?": "business hours",
    "where is my package": "track my order",
    "i want my money back": "refund",
    "can I pay with UPI": "payment methods",
    "forgot my password": "reset my password",
    "hello": "Hi hello hey",
    "what is the meaning of life": None,
}
ok = True
for q, expected in cases.items():
    r = bot.ask(q)
    hit = (r["matched"] is None) if expected is None else (expected.lower() in (r["matched"] or "").lower())
    ok &= hit
    print("PASS" if hit else "FAIL", "|", q, "->", r["matched"], round(r["score"], 2))
raise SystemExit(0 if ok else 1)
