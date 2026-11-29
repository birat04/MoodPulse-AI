import html
import re

URL_PATTERN = re.compile(r"https?://\S+|www\.\S+", re.IGNORECASE)
HTML_TAG_PATTERN = re.compile(r"<[^>]+>")
WHITESPACE_PATTERN = re.compile(r"\s+")

# Common text emoticons mapped to sentiment-friendly words/emojis while preserving negation
EMOTICON_MAP = {
    ":)": "😊",
    ":-)": "😊",
    ":D": "😄",
    ":-D": "😄",
    ":(": "😞",
    ":-(": "😞",
    ":'(": "😢",
    "<3": "❤️",
}


def preprocess_text(text: str) -> str:
    """
    Normalize text for sentiment analysis:
    - Unescape HTML entities and strip HTML tags
    - Strip URLs
    - Normalize common ASCII emoticons to Unicode emojis
    - Collapse extra whitespace
    - Preserve negation words (not, don't, never, etc.) and punctuation
    """
    if not text:
        return ""

    cleaned = html.unescape(text)
    cleaned = HTML_TAG_PATTERN.sub(" ", cleaned)
    cleaned = URL_PATTERN.sub(" ", cleaned)

    for emoticon, emoji in EMOTICON_MAP.items():
        cleaned = re.sub(rf"(?<!\S){re.escape(emoticon)}(?!\S)", emoji, cleaned)

    cleaned = WHITESPACE_PATTERN.sub(" ", cleaned).strip()
    return cleaned
