"""
Builds public/hindi/words-1.txt, the word list behind Hindi typing (src/domain/hindiTyping.ts): common Hindi words, most
used first, from wordfreq by Robyn Speer (CC BY-SA 4.0; public/hindi/NOTICE.txt), plus school words it lacks.
Run: pip install wordfreq && python3 scripts/build-hindi-words.py. Give a changed list a new number (it is cached).
"""
import re
import unicodedata
from wordfreq import top_n_list

# Words a school Hindi paper needs, wherever the list ranks them.
SCHOOL = """वर्तनी विलोम पर्यायवाची मुहावरा मुहावरे लोकोक्ति संज्ञा सर्वनाम विशेषण क्रिया क्रियाविशेषण कारक समास संधि उपसर्ग प्रत्यय तत्सम तद्भव
पुल्लिंग स्त्रीलिंग एकवचन बहुवचन अनुच्छेद गद्यांश पद्यांश काव्यांश शीर्षक भावार्थ सारांश कवि कवयित्री लेखक लेखिका कहानीकार परिश्रम परिश्रमी मेहनती ईमानदारी
ईमानदार दयालु साहसी आज्ञाकारी विद्यार्थी विद्यार्थियों अध्यापक अध्यापिका प्रधानाचार्य प्रधानाचार्या महोदय महोदया सविनय निवेदन आशीर्वाद प्रणाम नमस्ते
बँटाया बँटाना कमर कसना आँखों तारा आलय विद्या हिमालय पुस्तकालय भोजनालय देवालय महात्मा परोपकार सूर्योदय जल नीर वारि पवन समीर अग्नि आग धरती पृथ्वी
पेड़ वृक्ष तरु फूल पुष्प कुसुम चाँद चंद्रमा सूरज सूर्य भास्कर रोटी रोटियाँ चिट्ठी चिट्ठियाँ किताबें कहानियाँ लड़कियाँ लड़कियों खिड़कियाँ नदियाँ खाईं गईं
पढ़ीं लिखीं सुनाईं बनाईं पढ़ी लिखी खाई सुनाई बनाई धोई धोईं साफ़ ज़्यादा ज़रूरत फ़सल""".split()
# Abuse is never suggested to a child.
ABUSE = re.compile("चूत|चुत|मादर|बहनचोद|भेनचोद|चोद|लंड|लौड़|लोड़ा|लौंड|गांड|गाँड|गान्ड|भोस|रंडी|रण्डी|हराम|कमीन|झाट|झांट|भड़व|टट्टी|सेक्स|चुदा|चुदव|नंगी|नंगा|कुत्ति|साला|साले|साली|बलात्कार|पोर्न|ब्रा$|स्तन|योनि|लिंग$")
KEEP = {"पुल्लिंग", "स्त्रीलिंग", "मसाला", "मसाले", "सालाना", "लिंग"}

def norm(w):
    return unicodedata.normalize("NFC", w).replace("\u200c", "").replace("\u200d", "")

ranked = [norm(w) for w in top_n_list("hi", 60000)]
words = [w for w in ranked if re.fullmatch(r"[\u0901-\u0903\u0905-\u0939\u093c\u093e-\u094d\u0950\u0958-\u095f]+", w)]
words = [w for w in words if w in KEEP or not ABUSE.search(w)]
# A lone consonant is noise from the web, and so is a word starting with a vowel sign.
words = [w for w in words if (len(w) > 1 or w in "आओएव") and not re.match("[\u0901-\u0903\u093c\u093e-\u094d]", w)]

# One spelling of each word, the one schools teach: of two that sound the same, the other would only be offered as noise.
rank = {w: i for i, w in enumerate(words)}
SEPARATE = {"हंस", "ये", "मा", "काटा", "भाग"}
def better(w):
    """The standard spelling of w, when the list has it."""
    tries = []
    m = re.fullmatch("(.*[ा-ौअ-औि])य([ीे])(ं?)", w)
    if m:
        tries.append((m[1] + {"ी": "ई", "े": "ए"}[m[2]] + m[3], 50))  # चाहिये → चाहिए, गयी → गई
    m = re.fullmatch("(.*[क-ह])य([ीे])(ं?)", w)
    if m:
        tries.append((m[1] + {"ी": "ई", "े": "ए"}[m[2]] + m[3], 50))
    if re.search("[डढ](?!़)", w):
        tries.append((norm(re.sub("([डढ])(?!़)", "\\1़", w)), 1))  # पढता → पढ़ता
    if re.search("[ािीुूेैोौ]$", w):
        tries += [(w + "ं", 0.25), (w + "ँ", 0.25)]  # नही → नहीं
    if "ं" in w and not re.search("[िीेैोौ]ं", w):
        tries.append((w.replace("ं", "ँ"), 10))  # मां → माँ
    half = re.sub("ङ्(?=[कखगघ])|ञ्(?=[चछजझ])|ण्(?=[टठडढ])|न्(?=[तथदध])|म्(?=[पफबभ])", "ं", w)
    if half != w:
        tries.append((half, 50))  # सम्बन्ध → संबंध
    for t, times in tries:
        t = norm(t)
        if t != w and t in rank and rank[t] <= (rank[w] + 20) * times:
            return t
    return None
words = [w for w in words if w in SEPARATE or not better(w)]
out = list(dict.fromkeys(words[:2500] + [norm(w) for w in SCHOOL] + words[2500:]))
open("public/hindi/words-1.txt", "w").write("\n".join(out) + "\n")
print(len(out), "words")
