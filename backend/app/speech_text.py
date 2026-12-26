"""Prepare assistant Markdown for speech without sending markup as voice cues."""
import re


def speech_text(text: str) -> str:
    text = re.sub(r"```[\s\S]*?```|~~~[\s\S]*?~~~", " ", text)
    text = re.sub(r"!\[[^\]]*\]\([^\n)]*\)", " ", text)
    text = re.sub(r"\[([^\]\n]+)\]\([^\n)]*\)", r"\1", text)
    text = re.sub(r"https?://\S+", "", text)
    text = re.sub(r"<[^>\n]+>", "", text)
    text = re.sub(r"(?m)^\s*(?:#{1,6}\s+|>\s*|[-*+]\s+|\d+[.)]\s+)(?:\[[ xX]\]\s*)?", "", text)
    text = re.sub(r"(?m)^\s*\|?\s*:?-{3,}[^\n]*$", "", text)
    text = re.sub(r"[*_`#\[\]]", "", text)
    text = text.replace("|", ", ")
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    spoken = " ".join(line if line[-1] in ".!?,:;" else line + "." for line in lines)
    return re.sub(r"\s+", " ", spoken).strip()[:3000]
