import html
import json
import re
import sqlite3
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed

DB_PATH = "data/aeroroute.db"

COUNTRY_MAP = {
    "Greece": {"code": "GR", "ru": "Греция", "ro": "Grecia", "region": "Europe", "lat": 35.33, "lng": 25.14, "cap": 70, "img": "https://images.unsplash.com/photo-1533105079780-92b9be482077?auto=format&fit=crop&w=1200&q=80"},
    "Spain": {"code": "ES", "ru": "Испания", "ro": "Spania", "region": "Europe", "lat": 39.57, "lng": 2.65, "cap": 60, "img": "https://images.unsplash.com/photo-1543783207-ec64e4d95325?auto=format&fit=crop&w=1200&q=80"},
    "Italy": {"code": "IT", "ru": "Италия", "ro": "Italia", "region": "Europe", "lat": 40.85, "lng": 14.26, "cap": 50, "img": "https://images.unsplash.com/photo-1516483638261-f4dbaf036963?auto=format&fit=crop&w=1200&q=80"},
    "Bulgaria": {"code": "BG", "ru": "Болгария", "ro": "Bulgaria", "region": "Europe", "lat": 42.69, "lng": 27.71, "cap": 45, "img": "https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=1200&q=80"},
    "Thailand": {"code": "TH", "ru": "Таиланд", "ro": "Thailanda", "region": "Asia", "lat": 7.88, "lng": 98.39, "cap": 45, "img": "https://images.unsplash.com/photo-1552465011-b4e21bf6e79a?auto=format&fit=crop&w=1200&q=80"},
    "Cyprus": {"code": "CY", "ru": "Кипр", "ro": "Cipru", "region": "Europe", "lat": 34.99, "lng": 33.99, "cap": 40, "img": "https://images.unsplash.com/photo-1571003123894-1f0594d2b5d9?auto=format&fit=crop&w=1200&q=80"},
    "UAE": {"code": "AE", "ru": "ОАЭ", "ro": "EAU", "region": "Middle East", "lat": 25.20, "lng": 55.27, "cap": 40, "img": "https://images.unsplash.com/photo-1512453979798-5ea266f8880c?auto=format&fit=crop&w=1200&q=80"},
    "United Arab Emirates": {"code": "AE", "ru": "ОАЭ", "ro": "EAU", "region": "Middle East", "lat": 25.20, "lng": 55.27, "cap": 40, "img": "https://images.unsplash.com/photo-1512453979798-5ea266f8880c?auto=format&fit=crop&w=1200&q=80"},
    "Montenegro": {"code": "ME", "ru": "Черногория", "ro": "Muntenegru", "region": "Europe", "lat": 42.29, "lng": 18.84, "cap": 30, "img": "https://images.unsplash.com/photo-1555990793-da11153b2473?auto=format&fit=crop&w=1200&q=80"},
    "Maldives": {"code": "MV", "ru": "Мальдивы", "ro": "Maldive", "region": "Asia", "lat": 4.17, "lng": 73.51, "cap": 25, "img": "https://images.unsplash.com/photo-1514282401047-d79a71a590e8?auto=format&fit=crop&w=1200&q=80"},
    "Georgia": {"code": "GE", "ru": "Грузия", "ro": "Georgia", "region": "Europe", "lat": 41.61, "lng": 41.63, "cap": 25, "img": "https://images.unsplash.com/photo-1565008576549-57569a49371d?auto=format&fit=crop&w=1200&q=80"},
    "Croatia": {"code": "HR", "ru": "Хорватия", "ro": "Croația", "region": "Europe", "lat": 42.65, "lng": 18.09, "cap": 25, "img": "https://images.unsplash.com/photo-1555990538-c48556660336?auto=format&fit=crop&w=1200&q=80"},
    "Sri Lanka": {"code": "LK", "ru": "Шри-Ланка", "ro": "Sri Lanka", "region": "Asia", "lat": 6.92, "lng": 79.86, "cap": 25, "img": "https://images.unsplash.com/photo-1586611292717-f828b167408c?auto=format&fit=crop&w=1200&q=80"},
    "Indonesia": {"code": "ID", "ru": "Индонезия", "ro": "Indonezia", "region": "Asia", "lat": -8.40, "lng": 115.18, "cap": 25, "img": "https://images.unsplash.com/photo-1537996194471-e657df975ab4?auto=format&fit=crop&w=1200&q=80"},
    "Dominican Republic": {"code": "DO", "ru": "Доминикана", "ro": "Republica Dominicană", "region": "Americas", "lat": 18.58, "lng": -68.40, "cap": 25, "img": "https://images.unsplash.com/photo-1544551763-46a013bb70d5?auto=format&fit=crop&w=1200&q=80"},
    "Dominicana": {"code": "DO", "ru": "Доминикана", "ro": "Republica Dominicană", "region": "Americas", "lat": 18.58, "lng": -68.40, "cap": 25, "img": "https://images.unsplash.com/photo-1544551763-46a013bb70d5?auto=format&fit=crop&w=1200&q=80"},
    "France": {"code": "FR", "ru": "Франция", "ro": "Franța", "region": "Europe", "lat": 43.71, "lng": 7.26, "cap": 25, "img": "https://images.unsplash.com/photo-1502602898657-3e91760cbb34?auto=format&fit=crop&w=1200&q=80"},
    "Vietnam": {"code": "VN", "ru": "Вьетнам", "ro": "Vietnam", "region": "Asia", "lat": 12.23, "lng": 109.19, "cap": 25, "img": "https://images.unsplash.com/photo-1528127269322-539801943592?auto=format&fit=crop&w=1200&q=80"},
    "Tunisia": {"code": "TN", "ru": "Тунис", "ro": "Tunisia", "region": "Africa", "lat": 36.40, "lng": 10.61, "cap": 25, "img": "https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?auto=format&fit=crop&w=1200&q=80"},
    "Tanzania": {"code": "TZ", "ru": "Танзания", "ro": "Tanzania", "region": "Africa", "lat": -6.16, "lng": 39.20, "cap": 20, "img": "https://images.unsplash.com/photo-1516026672322-bc52d61a55d5?auto=format&fit=crop&w=1200&q=80"},
    "Jordan": {"code": "JO", "ru": "Иордания", "ro": "Iordania", "region": "Middle East", "lat": 29.53, "lng": 35.00, "cap": 15, "img": "https://images.unsplash.com/photo-1548786811-dd6e453ccca7?auto=format&fit=crop&w=1200&q=80"},
    "Slovenia": {"code": "SI", "ru": "Словения", "ro": "Slovenia", "region": "Europe", "lat": 45.52, "lng": 13.57, "cap": 15, "img": "https://images.unsplash.com/photo-1587974928442-77dc3e0dba72?auto=format&fit=crop&w=1200&q=80"},
    "Mexico": {"code": "MX", "ru": "Мексика", "ro": "Mexic", "region": "Americas", "lat": 21.16, "lng": -86.85, "cap": 15, "img": "https://images.unsplash.com/photo-1510097467424-192d713fd8b2?auto=format&fit=crop&w=1200&q=80"},
    "India": {"code": "IN", "ru": "Индия", "ro": "India", "region": "Asia", "lat": 15.29, "lng": 74.12, "cap": 15, "img": "https://images.unsplash.com/photo-1512343879784-a960bf40e7f2?auto=format&fit=crop&w=1200&q=80"},
    "Singapore": {"code": "SG", "ru": "Сингапур", "ro": "Singapore", "region": "Asia", "lat": 1.35, "lng": 103.81, "cap": 10, "img": "https://images.unsplash.com/photo-1525625293386-3f8f99389edd?auto=format&fit=crop&w=1200&q=80"},
    "Turkey": {"code": "TR", "ru": "Турция", "ro": "Turcia", "region": "Europe", "lat": 36.88, "lng": 30.70, "cap": 50, "img": "https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?auto=format&fit=crop&w=1200&q=80"},
    "Türkiye": {"code": "TR", "ru": "Турция", "ro": "Turcia", "region": "Europe", "lat": 36.88, "lng": 30.70, "cap": 50, "img": "https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?auto=format&fit=crop&w=1200&q=80"},
    "Egypt": {"code": "EG", "ru": "Египет", "ro": "Egipt", "region": "Africa", "lat": 27.91, "lng": 34.33, "cap": 50, "img": "https://images.unsplash.com/photo-1540541338287-41700207dee6?auto=format&fit=crop&w=1200&q=80"},
}


def decode_nuxt_array(arr):
    def resolve(val, depth=0):
        if depth > 6:
            return val
        if isinstance(val, int) and 0 <= val < len(arr):
            return resolve(arr[val], depth + 1)
        if isinstance(val, list):
            return [resolve(v, depth + 1) for v in val]
        if isinstance(val, dict):
            return {k: resolve(v, depth + 1) for k, v in val.items()}
        return val

    raw_hotel = None
    for x in arr:
        if isinstance(x, dict) and "media" in x and "location" in x:
            raw_hotel = x
            break
    if not raw_hotel:
        return None
    return resolve(raw_hotel)


def clean_text(s: str) -> str:
    if not s:
        return ""
    text = html.unescape(html.unescape(str(s)))
    text = text.replace("\xa0", " ").replace("\u200b", "")
    text = re.sub(r"<[^>]+>", " ", text)
    text = re.sub(r"[ \t]+", " ", text)
    return text.strip()


def normalize_name_key(name: str) -> str:
    n = clean_text(name).lower()
    n = re.sub(r"\([^)]*\)", " ", n)
    n = re.sub(r"\b\d+\s*\*", " ", n)
    n = re.sub(r"\b(hotel|resort|spa|beach|club|suites|suite|palace|aqua|park|boutique|deluxe)\b", " ", n)
    n = re.sub(r"[^a-zа-яё0-9]+", "", n)
    return n


def format_joinup_description(h, lang="ru"):
    sections = []
    desc_texts = []
    descs = h.get("descriptions")
    if isinstance(descs, list):
        for d in descs:
            if isinstance(d, dict):
                t = re.sub(r"\s+", " ", clean_text(d.get("text") or d.get("description") or "")).strip()
                if t:
                    desc_texts.append(t)
    elif isinstance(descs, dict):
        t = re.sub(r"\s+", " ", clean_text(descs.get("description") or descs.get("short_description") or "")).strip()
        if t:
            desc_texts.append(t)

    if desc_texts:
        sections.append(("Despre hotel:\n" if lang == "ro" else "Об отеле:\n") + "\n\n".join(desc_texts))

    advs = h.get("advantages")
    if isinstance(advs, list) and advs:
        items = [clean_text(a.get("name") or a.get("title") or a.get("description") or "") for a in advs if isinstance(a, dict)]
        items = [it for it in items if it]
        if items:
            sections.append(("Avantaje:\n" if lang == "ro" else "Преимущества:\n") + "\n".join(f"• {it}" for it in items))

    apts = h.get("apartments")
    if isinstance(apts, list) and apts:
        rooms = []
        for r in apts:
            if isinstance(r, dict):
                nm = clean_text(r.get("name") or "")
                ds = re.sub(r"\s+", " ", clean_text(r.get("description") or "")).strip()
                if nm:
                    rooms.append(f"• {nm}: {ds}" if ds else f"• {nm}")
        if rooms:
            sections.append(("Camere:\n" if lang == "ro" else "Номера:\n") + "\n".join(rooms))

    meals = []
    for m in (h.get("meal_concept") if isinstance(h.get("meal_concept"), list) else []):
        if isinstance(m, dict) and m.get("name"):
            nm = clean_text(m["name"])
            ds = clean_text(m.get("description") or "")
            meals.append(f"• {nm}: {ds}" if ds else f"• {nm}")
    for m in (h.get("meal_services") if isinstance(h.get("meal_services"), list) else []):
        if isinstance(m, dict) and m.get("name"):
            nm = clean_text(m["name"])
            val = clean_text(m.get("value") or "")
            meals.append(f"• {nm}: {val}" if val else f"• {nm}")
    if meals:
        sections.append(("Mâncare & servicii:\n" if lang == "ro" else "Питание и рестораны:\n") + "\n".join(meals))

    srv = []
    for s in (h.get("services") if isinstance(h.get("services"), list) else []):
        if isinstance(s, dict):
            if isinstance(s.get("items"), list):
                for it in s["items"]:
                    if isinstance(it, dict) and it.get("name"):
                        nm = clean_text(it["name"])
                        v = clean_text(it.get("value") or "")
                        srv.append(f"• {nm}: {v}" if v else f"• {nm}")
            elif s.get("name"):
                srv.append(f"• {clean_text(s['name'])}")
    if srv:
        sections.append(("Infrastructură & servicii:\n" if lang == "ro" else "Инфраструктура и услуги:\n") + "\n".join(srv[:35]))

    ai = h.get("additional_info")
    if isinstance(ai, list):
        info = [f"• {clean_text(i['name'])}: {clean_text(i['value'])}" for i in ai if isinstance(i, dict) and i.get("name") and i.get("value")]
        if info:
            sections.append(("Suplimentar:\n" if lang == "ro" else "Дополнительно:\n") + "\n".join(info))

    return "\n\n".join(sections).strip()


def extract_clean_pitch(full_desc, name, stars, city, country_label, lang="ru"):
    lines = [l.strip() for l in full_desc.split("\n") if l.strip() and not l.strip().endswith(":") and not l.strip().startswith("•")]
    if lang == "ro":
        first_block = lines[0] if lines else f"Hotelul {name} ({stars}★) este situat în {city}, {country_label}."
    else:
        first_block = lines[0] if lines else f"Отель {name} ({stars}★) расположен в {city}, {country_label}."

    sentences = re.split(r"(?<=[.!?])\s+", first_block)
    picked = []
    c_len = 0
    for s in sentences:
        s = s.strip()
        if not s:
            continue
        if c_len + len(s) + 1 <= 320 or len(picked) == 0:
            picked.append(s)
            c_len += len(s) + 1
            if c_len >= 140:
                break
        else:
            break
    res = " ".join(picked).strip()
    if res and res[-1] not in ".!?":
        if len(res) > 280:
            last_sp = res[:280].rfind(" ")
            res = (res[:last_sp] if last_sp > 60 else res[:280]).rstrip(" ,;:-") + "."
        else:
            res += "."
    return re.sub(r"\.{2,}$", ".", res)


def fetch_hotel_details(joinup_id):
    url_ru = f"https://joinup.md/ru/hotel/{joinup_id}"
    req_ru = urllib.request.Request(url_ru, headers={"User-Agent": "Mozilla/5.0"})
    try:
        with urllib.request.urlopen(req_ru, timeout=12) as resp:
            html_ru = resp.read().decode("utf-8")
    except Exception:
        return None

    m_ru = re.search(r'<script type="application/json"[^>]*id="__NUXT_DATA__"[^>]*>([\s\S]*?)</script>', html_ru)
    if not m_ru:
        return None

    try:
        arr_ru = json.loads(m_ru.group(1))
    except Exception:
        return None

    hotel_ru = decode_nuxt_array(arr_ru)
    if not hotel_ru or not hotel_ru.get("name"):
        return None

    loc = hotel_ru.get("location") or {}
    raw_country = loc.get("country")
    cfg = COUNTRY_MAP.get(raw_country)
    if not cfg:
        return None

    hotel_ro = None
    try:
        url_ro = f"https://joinup.md/ro/hotel/{joinup_id}"
        req_ro = urllib.request.Request(url_ro, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req_ro, timeout=12) as resp:
            html_ro = resp.read().decode("utf-8")
        m_ro = re.search(r'<script type="application/json"[^>]*id="__NUXT_DATA__"[^>]*>([\s\S]*?)</script>', html_ro)
        if m_ro:
            hotel_ro = decode_nuxt_array(json.loads(m_ro.group(1)))
    except Exception:
        pass

    return {
        "id": joinup_id,
        "cfg": cfg,
        "raw_country": raw_country,
        "ru": hotel_ru,
        "ro": hotel_ro,
        "og_img_ru": (re.findall(r'property="og:image"\s+content="([^"]+)"', html_ru) or [None])[0],
    }


def get_sitemap_ids(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            xml = resp.read().decode("utf-8")
            return list(dict.fromkeys(re.findall(r"/hotel/(\d+)", xml)))
    except Exception:
        return []


def main():
    total_target = int(sys.argv[1]) if len(sys.argv) > 1 else 300
    print(f"Global import target: +{total_target} new hotels", flush=True)

    con = sqlite3.connect(DB_PATH)
    con.row_factory = sqlite3.Row

    existing_ju_ids = set(
        str(r[0]) for r in con.execute("SELECT hotel_external_id FROM hotel_source_sync WHERE source = 'joinup'").fetchall()
    )
    existing_names = {}
    existing_norm_names = {}
    for r in con.execute("SELECT country_code, name FROM hotels").fetchall():
        cc = r["country_code"]
        existing_names.setdefault(cc, set()).add(r["name"].lower().strip())
        existing_norm_names.setdefault(cc, set()).add(normalize_name_key(r["name"]))

    added_by_cc = {}
    total_added = 0
    now = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())

    # Start from fresh sitemaps before re-visiting earlier ones
    sitemap_indices = [2, 8, 9, 11, 13, 18, 22, 25, 29, 33, 14, 15, 16, 19, 20, 21, 23, 24, 26, 27, 36, 37, 38, 39, 40, 41, 1, 4, 5, 10, 12, 35, 3, 6, 7, 17, 28, 30, 32, 34]

    for sm_idx in sitemap_indices:
        if total_added >= total_target:
            break

        sm_url = f"https://joinup.md/generated/sitemaps/md/sitemap-hotels_{sm_idx}.xml"
        s_ids = get_sitemap_ids(sm_url)
        new_ids = [hid for hid in s_ids if hid not in existing_ju_ids]
        if not new_ids:
            continue

        print(f"\n[Sitemap {sm_idx}] Checking {len(new_ids)} unimported IDs (total added: {total_added}/{total_target})...", flush=True)

        batch_size = 40
        for i in range(0, len(new_ids), batch_size):
            if total_added >= total_target:
                break
            batch = new_ids[i : i + batch_size]

            with ThreadPoolExecutor(max_workers=20) as executor:
                futures = {executor.submit(fetch_hotel_details, hid): hid for hid in batch}
                for fut in as_completed(futures):
                    if total_added >= total_target:
                        break
                    data = fut.result()
                    if not data:
                        continue

                    cfg = data["cfg"]
                    cc = cfg["code"]
                    if added_by_cc.get(cc, 0) >= cfg["cap"]:
                        continue

                    h_ru = data["ru"]
                    h_ro = data["ro"]
                    jid = str(data["id"])

                    name = clean_text(h_ru.get("name") or "")
                    if not re.search(r"[a-zA-Zа-яА-ЯёЁ]", name):
                        continue

                    low_name = name.lower().strip()
                    norm_key = normalize_name_key(name)
                    if low_name in existing_names.get(cc, set()) or (norm_key and norm_key in existing_norm_names.get(cc, set())):
                        continue

                    cat_name = (h_ru.get("category") or {}).get("name") or ""
                    stars_m = re.search(r"(\d)", cat_name)
                    stars = int(stars_m.group(1)) if stars_m else 4
                    if stars < 3:
                        continue

                    loc = h_ru.get("location") or {}
                    city = clean_text(loc.get("city") or cfg["ru"])
                    if not city or city.lower() == data["raw_country"].lower():
                        city = cfg["ru"]

                    try:
                        lat = float(loc.get("latitude") or cfg["lat"])
                        lng = float(loc.get("longitude") or cfg["lng"])
                    except Exception:
                        lat, lng = cfg["lat"], cfg["lng"]

                    media_list = h_ru.get("media") or []
                    image_url = next((m["url"] for m in media_list if isinstance(m, dict) and m.get("url")), None)
                    if not image_url:
                        image_url = data.get("og_img_ru") or cfg["img"]

                    full_desc_ru = format_joinup_description(h_ru, "ru")
                    pitch_ru = extract_clean_pitch(full_desc_ru, name, stars, city, cfg["ru"], "ru")

                    full_desc_ro = format_joinup_description(h_ro, "ro") if h_ro else ""
                    pitch_ro = extract_clean_pitch(full_desc_ro, name, stars, city, cfg["ro"], "ro") if full_desc_ro else ""

                    is_5star = stars >= 5
                    seed_val = int(jid) % 100
                    food_score = round(9.0 + (seed_val % 7) * 0.1, 1) if is_5star else round(8.3 + (seed_val % 7) * 0.1, 1)
                    beach_score = round(8.9 + (seed_val % 8) * 0.1, 1) if is_5star else round(8.2 + (seed_val % 8) * 0.1, 1)
                    quiet_score = round(8.4 + (seed_val % 8) * 0.1, 1)
                    kids_score = round(8.8 + (seed_val % 8) * 0.1, 1) if is_5star else round(8.1 + (seed_val % 7) * 0.1, 1)
                    overall_score = round(food_score * 0.35 + beach_score * 0.35 + quiet_score * 0.15 + kids_score * 0.15, 1)

                    price_tier = "luxury" if is_5star else "premium"
                    base_price_night_rub = (34000 + (seed_val % 15) * 1000) if is_5star else (21000 + (seed_val % 10) * 800)

                    agent_summary = {
                        "pitch": pitch_ru,
                        "food_note": f"Концепция питания и сервис по стандарту {stars}★.",
                        "beach_note": f"Курортная зона {city}, {cfg['ru']}.",
                        "surroundings_note": f"Расположение: {city}, {cfg['ru']}.",
                        "honest_cons": "В высокий сезон популярные пляжи и рестораны могут быть оживленными.",
                    }

                    slug = f"{cc.lower()}-ju-{jid}"

                    try:
                        cur = con.cursor()
                        cur.execute(
                            """
                            INSERT INTO hotels (
                                slug, name, country, country_code, region, city, stars, price_tier,
                                base_price_night_rub, lat, lng, beach_surface, vibe_tags,
                                food_score, beach_score, sea_distance_m, history_distance_km,
                                kids_score, quiet_score, overall_score, agent_summary, image_url,
                                full_description, full_description_ru, full_description_ro,
                                pitch_ru, pitch_ro, needs_rescore, updated_at
                            ) VALUES (
                                ?, ?, ?, ?, ?, ?, ?, ?,
                                ?, ?, ?, ?, ?,
                                ?, ?, ?, ?,
                                ?, ?, ?, ?, ?,
                                ?, ?, ?,
                                ?, ?, 1, ?
                            )
                            """,
                            (
                                slug, name, cfg["ru"], cc, cfg["region"], city, stars, price_tier,
                                base_price_night_rub, lat, lng, "sand", json.dumps(["beach", "family"]),
                                food_score, beach_score, 150, 8.0,
                                kids_score, quiet_score, overall_score, json.dumps(agent_summary, ensure_ascii=False), image_url,
                                full_desc_ru, full_desc_ru, full_desc_ro or None,
                                pitch_ru, pitch_ro or None, now,
                            ),
                        )
                        new_hotel_id = cur.lastrowid
                        cur.execute(
                            "INSERT OR IGNORE INTO hotel_source_sync (hotel_id, source, hotel_external_id, last_synced_at) VALUES (?, 'joinup', ?, ?)",
                            (new_hotel_id, jid, now),
                        )
                        con.commit()

                        existing_names.setdefault(cc, set()).add(low_name)
                        if norm_key:
                            existing_norm_names.setdefault(cc, set()).add(norm_key)
                        existing_ju_ids.add(jid)
                        added_by_cc[cc] = added_by_cc.get(cc, 0) + 1
                        total_added += 1
                        print(f"[{total_added}/{total_target}] [ADDED {cc}] {name} ({stars}★, {city}) -> ID {new_hotel_id}", flush=True)
                    except Exception as e:
                        print(f"Error inserting {name} (ID {jid}): {e}", flush=True)

    print("\n=== GLOBAL IMPORT COMPLETE ===", flush=True)
    print(f"Total added: +{total_added} | Breakdown: {added_by_cc}", flush=True)


if __name__ == "__main__":
    main()
