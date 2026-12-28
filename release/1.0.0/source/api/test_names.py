from fastapi import HTTPException
try:
    from app.services.name_policy import validate_name
except ModuleNotFoundError:
    from name_policy import validate_name
allowed = ["María José", "Ñoño", "Pachi", "CompuTech", "Computadora", "Ricardo", "Ximena", "Isabel", "Claudia", "González", "José-Raúl", "D'Angelo", "Pato7", "Nube", "Núria", "Niño", "Emilio", "Mar Ensayo", "Sol Ensayo", "Lupita23", "La Piñata", "Maximus", "El Chilaquil", "Jorge", "Axolotito", "Mamá", "Ángel", "La Luna", "Año Nuevo", "Chispas", "Paloma", "Axo_07", "Paco", "Amparo", "Benito", "Alejandro", "Gael", "Marisol"]
blocked = ["puto", "EL PÜT0", "P-U-T-A", "put0_88", "p.e.n.d.e.j.o", "peeeeendejoooo", "P3ND3J0", "chingatumadre", "culero", "M1erda", "h d p", "ChInG4", "xXPUTOXx", "c u l o", "verga", "p_u_t_a", "puta123", "p1nch3", "cabrón", "maricón", "mames", "joto", "pene", "porn0", "nazi", "fuck", "shit", "Bitch", "kys","alv","zorra", "F U C K", "p\u200buto", "Admin", "Axolotto oficial", "@contacto", "cel5511112233", "https://test", "🙏", " ", "____", "pυta", "n4z1", "puta madre", "mamada", "pendeja", "N1gg3r"]
def test_names():
    for name in allowed:
        assert validate_name(name)==name
    for name in blocked:
        try:
            validate_name(name)
            raise AssertionError(name)
        except HTTPException as e:
            assert e.status_code==422
    assert validate_name("  Jose\u0301  Luis  ")=="José Luis"
    print("PASS name policy", len(allowed),len(blocked))
if __name__=="__main__":
    test_names()