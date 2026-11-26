"""FAQ matching engine: preprocessing (NLTK) + TF-IDF cosine similarity."""
import json
import re
from pathlib import Path

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

# NLTK's regexp tokenizer and stemmer are pure Python and need no downloads,
# so deployment on Render doesn't require nltk.download().
try:
    from nltk.stem import PorterStemmer
    from nltk.tokenize import RegexpTokenizer

    _tokenizer = RegexpTokenizer(r"[a-z0-9]+")
    _stem = PorterStemmer().stem
    tokenize = _tokenizer.tokenize
except ImportError:  # fallback so the app still runs without NLTK
    tokenize = re.compile(r"[a-z0-9]+").findall

    def _stem(w):
        for suf in ("ing", "ed", "es", "s"):
            if w.endswith(suf) and len(w) - len(suf) >= 3:
                return w[: -len(suf)]
        return w

# Small built-in stopword list (avoids the NLTK stopwords download).
STOPWORDS = set("""a an the is are was were be been am do does did can could will would should
i me my we our you your it its to of in on at for from by with and or but if so as this that
these those there here please tell about what whats who which""".split())


def preprocess(text: str) -> str:
    tokens = tokenize(text.lower())
    return " ".join(_stem(t) for t in tokens if t not in STOPWORDS)


class FAQBot:
    def __init__(self, faq_path="faqs.json", threshold=0.15):
        data = json.loads(Path(faq_path).read_text(encoding="utf-8"))
        self.faqs = data
        self.threshold = threshold
        corpus = [preprocess(f"{f['question']} {f['question']} {f.get('keywords', '')} {f['answer']}") for f in data]
        self.vectorizer = TfidfVectorizer(ngram_range=(1, 2))
        self.matrix = self.vectorizer.fit_transform(corpus)

    def ask(self, message: str, n_suggestions=3):
        cleaned = preprocess(message)
        if not cleaned:
            return {"answer": "Could you type a question? I can help with orders, shipping, returns and more.",
                    "score": 0.0, "matched": None, "suggestions": []}
        scores = cosine_similarity(self.vectorizer.transform([cleaned]), self.matrix)[0]
        order = scores.argsort()[::-1]
        best = int(order[0])
        if scores[best] >= self.threshold:
            return {"answer": self.faqs[best]["answer"], "score": float(scores[best]),
                    "matched": self.faqs[best]["question"], "suggestions": []}
        suggestions = [self.faqs[int(i)]["question"] for i in order[:n_suggestions] if scores[int(i)] > 0]
        return {"answer": "Sorry, I couldn't find a good answer to that. Did you mean one of these?",
                "score": float(scores[best]), "matched": None,
                "suggestions": suggestions or [f["question"] for f in self.faqs[:n_suggestions]]}
