"""Family-safe player, pet and board names. No names are logged here."""
import re
import unicodedata
from fastapi import HTTPException

MESSAGE = "Elige otro nombre para que todos puedan jugar a gusto. Usa letras, números, espacios, guion o apóstrofo."
# Compare a separate skeleton. Preserve accents and spelling in the displayed value.
STRONG = r"ch[i1]ng(?:a|o|u|e)|chingad|chingon|hij[oa]d[e]?p[u]t|hij[oa]delaching|put[ao]madre|pendej|pendj|pndj|pinch[e3]|culer|cabron|mierda|m[iy]erda|mrda|mam[aá]verga|m[aá]m[oó]n|verga|berga|verg[a4]s|putis|putit[ao]|putaz|puter[iy]|maric[oó]n|marik[oó]n|jotit[ao]|jot[o0]s|jodete|malparid|gilipoll|bolud[oa]|pajer[oa]|estupid|imbecil|prostitut|porn[o0]|hentai|violador|pedofil|nazi|hitler|chingatumadre|chupapija|chupamela|chingas|cogeme|cogel[oae]|cogid[ao]|chingue|chingad|pitochico|mierd|pichacorta|chingatum|chinguen|fuck|bitch|asshole|dickhead|bullshit|motherf|nigg[ae]|nig(?:er|a)\b|fagg[o0]t|whore|slut|cunt|killurself|matate|suicidate"
WORD = r"put[ao]s?|put[ie]|pvt[ao]s?|putx|zorr[ao]s?|cul[oa]s?|pene[s]?|pito[s]?|tetas?|nalga[s]?|culo[s]?|caca[s]?|mierd[a]?|pedo[s]?|gayde[mn]|putamadre|jot[oa]s?|marica[s]?|marika[s]?|mamon[a]?s?|mamada[s]?|mames|nmms|nms|hdp|hdspm|hdtpm|ctm|chinga|alv|v[er]?rg|vga|weypendejo|chingon|idiota[s]?|babos[oa]s?|perra[s]?|cono|carajo|pija[s]?|polla[s]?|putana|pt[ao]|kbron|chingon|pvt[ao]|putin|puneta|conchatumadre|webon|huevon|mrd|mamar|sexo|sex|xxx|vagina|anoanal|anal|nudes?|dick[s]?|cock[s]?|ass|shit|bastard|kys|wtf|stfu|puta[s]?|pucha|chingadamadre|ptm|puta[zs]o|putines?"
PREFIX = r"(?:el|la|soy|un|una|tu|mi|los|las|super|don|x|mega|pro|pinche|maldito|maldita|se[ñn]or|sr|mr|rey|tio|eres|eresun|eresuna|muy|te|veteal|chupa|come|puro|puta|no|hola|tueres|tuput[ao])"
SUFFIX = r"(?:x|pro|xd|de|del|mx|gamer|lol|madre|puta|mayor|papa|tu|t[ou]s?|yo|eres|master|real|wey|ax[o]?|mex|loco|loka|loco|cito|cita|mama|de[lt].*)"
BARRIER = re.compile(STRONG)
TOKEN = re.compile(r"(?:"+PREFIX+r"){0,3}(?:"+WORD+r")(?:"+SUFFIX+r"){0,3}")
DIGITS = str.maketrans("01345789", "oieastbg")
def validate_name(value: str) -> str:
    name = unicodedata.normalize("NFC", value).strip()
    def reject():
        raise HTTPException(422, MESSAGE)
    if (not name or len(name)>50 or not re.fullmatch(r"[A-Za-zÀ-ÖØ-öø-ÿ0-9 _’'\-]+",name)
            or not re.search(r"[A-Za-zÀ-ÖØ-öø-ÿ]",name)):
        reject()
    name = " ".join(name.split())
    clean = "".join(c for c in unicodedata.normalize("NFKD", name.lower()) if not unicodedata.combining(c))
    if re.search(r"(?:\d\D*){8}",clean) or re.fullmatch(r"(?:axolotto|soporte|admin|moderador|staff|oficial|administrador|equipoaxolotto|soporteaxolotto|axolottooficial|axolottostaff|axolottoadmin)",re.sub("[^a-z]","",clean)):
        reject()
    chunks=re.findall("[a-z0-9]+",clean)
    for n,token in enumerate(chunks):
        # Catch separators and alternating digits without substring bans on ordinary names.
        items=[token, "".join(chunks)] if n==0 else [token]
        for item in items:
            for form in (item.strip("0123456789"),item,item.lstrip("0123456789"),item.rstrip("0123456789"),re.sub("[0-9]","",item)):
                flat=re.sub(r"(.)\1+", r"\1",form.translate(DIGITS))
                if BARRIER.search(flat) or TOKEN.fullmatch(flat) or BARRIER.search(form.translate(DIGITS)) or TOKEN.fullmatch(form.translate(DIGITS)):
                    reject()
    return name
