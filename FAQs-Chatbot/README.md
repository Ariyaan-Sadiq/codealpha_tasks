# FAQ Chatbot (Flask + NLTK + scikit-learn)

Preprocesses text (tokenize, lowercase, stopword removal, stemming), matches the user's
message to the closest FAQ with TF-IDF + cosine similarity, and shows the answer in a chat UI.

**Live Demo:** [https://codealpha-tasks-a5ia.onrender.com/](https://codealpha-tasks-a5ia.onrender.com/)

## Run locally
    pip install -r requirements.txt
    python app.py            # http://127.0.0.1:5000
    python test_bot.py       # sanity tests

## Customize
Edit `faqs.json` (`question`, `answer`, optional `keywords` for synonyms). Tune `threshold` in `chatbot.py`.

## Deploy on Render
1. Push this folder to a GitHub repo.
2. Render dashboard -> New -> Blueprint (uses `render.yaml`), or New -> Web Service with:
   - Build: `pip install -r requirements.txt`
   - Start: `gunicorn app:app --bind 0.0.0.0:$PORT`
   - Health check path: `/health`
3. Free instances sleep after inactivity, so the first request can take ~30-60s.
