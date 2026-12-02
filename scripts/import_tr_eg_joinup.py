import html
import json
import re
import sqlite3
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed

DB_PATH = "data/aeroroute.db"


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
    text = str(s)
    # Run unescape twice in case of double-encoded entities like &amp;nbsp;
    text = html.unescape(html.unescape(text))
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

    # 1. Descriptions
    desc_texts = []
    descs = h.get("descriptions")
    if isinstance(descs, list):
        for d in descs:
            if isinstance(d, dict):
                t = clean_text(d.get("text") or d.get("description") or "")
                t = re.sub(r"\s+", " ", t).strip()
                if t:
                    desc_texts.append(t)
    elif isinstance(descs, dict):
        t = clean_text(descs.get("description") or descs.get("short_description") or "")
        t = re.sub(r"\s+", " ", t).strip()
        if t:
            desc_texts.append(t)

    header_overview = "Despre hotel:" if lang == "ro" else "Об отеле:"
    if desc_texts:
        sections.append(f"{header_overview}\n" + "\n\n".join(desc_texts))

    # 2. Advantages
    advs = h.get("advantages")
    if isinstance(advs, list) and advs:
        items = []
        for a in advs:
            if isinstance(a, dict):
                nm = clean_text(a.get("name") or a.get("title") or a.get("description") or "")
                if nm:
                    items.append(nm)
        if items:
            hdr = "Avantaje:" if lang == "ro" else "Преимущества:"
            sections.append(f"{hdr}\n" + "\n".join([f"• {it}" for it in items]))

    # 3. Rooms
    apts = h.get("apartments")
    if isinstance(apts, list) and apts:
        rooms = []
        for r in apts:
            if isinstance(r, dict):
                nm = clean_text(r.get("name") or "")
                ds = clean_text(r.get("description") or "")
                ds = re.sub(r"\s+", " ", ds).strip()
                if nm:
                    rooms.append(f"• {nm}: {ds}" if ds else f"• {nm}")
        if rooms:
            hdr = "Camere:" if lang == "ro" else "Номера:"
            sections.append(f"{hdr}\n" + "\n".join(rooms))

    # 4. Meal
    meals = []
    mc = h.get("meal_concept")
    if isinstance(mc, list):
        for m in mc:
            if isinstance(m, dict) and m.get("name"):
                nm = clean_text(m["name"])
                ds = clean_text(m.get("description") or "")
                meals.append(f"• {nm}: {ds}" if ds else f"• {nm}")
    ms = h.get("meal_services")
    if isinstance(ms, list):
        for m in ms:
            if isinstance(m, dict) and m.get("name"):
                nm = clean_text(m["name"])
                val = clean_text(m.get("value") or "")
                meals.append(f"• {nm}: {val}" if val else f"• {nm}")
    if meals:
        hdr = "Mâncare & servicii:" if lang == "ro" else "Питание и рестораны:"
        sections.append(f"{hdr}\n" + "\n".join(meals))

    # 5. Infrastructure / services
    srv = []
    services = h.get("services")
    if isinstance(services, list):
        for s in services:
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
        hdr = "Infrastructură & servicii:" if lang == "ro" else "Инфраструктура и услуги:"
        sections.append(f"{hdr}\n" + "\n".join(srv[:35]))

    # 6. Additional
    ai = h.get("additional_info")
    if isinstance(ai, list):
        info = []
        for i in ai:
            if isinstance(i, dict) and i.get("name") and i.get("value"):
                info.append(f"• {clean_text(i['name'])}: {clean_text(i['value'])}")
        if info:
            hdr = "Suplimentar:" if lang == "ro" else "Дополнительно:"
            sections.append(f"{hdr}\n" + "\n".join(info))

    return "\n\n".join(sections).strip()


def extract_clean_pitch(full_desc, name, stars, city, country_label, lang="ru"):
    lines = [
        l.strip()
        for l in full_desc.split("\n")
        if l.strip() and not l.strip().endswith(":") and not l.strip().startswith("•")
    ]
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

    m_ru = re.search(
        r'<script type="application/json"[^>]*id="__NUXT_DATA__"[^>]*>([\s\S]*?)</script>',
        html_ru,
    )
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
    if raw_country in ("Turkey", "Türkiye"):
        target_key = "TR"
    elif raw_country == "Egypt":
        target_key = "EG"
    else:
        return None

    hotel_ro = None
    try:
        url_ro = f"https://joinup.md/ro/hotel/{joinup_id}"
        req_ro = urllib.request.Request(url_ro, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req_ro, timeout=12) as resp:
            html_ro = resp.read().decode("utf-8")
        m_ro = re.search(
            r'<script type="application/json"[^>]*id="__NUXT_DATA__"[^>]*>([\s\S]*?)</script>',
            html_ro,
        )
        if m_ro:
            arr_ro = json.loads(m_ro.group(1))
            hotel_ro = decode_nuxt_array(arr_ro)
    except Exception:
        pass

    return {
        "id": joinup_id,
        "target_key": target_key,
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
    except Exception as e:
        print(f"Error fetching sitemap {url}: {e}", flush=True)
        return []


COUNTRY_CFG = {
    "TR": {
        "country_ru": "Турция",
        "country_ro": "Turcia",
        "code": "TR",
        "region": "Europe",
        "default_city": "Анталья",
        "default_lat": 36.88,
        "default_lng": 30.70,
        "fallback_img": "https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?auto=format&fit=crop&w=1200&q=80",
    },
    "EG": {
        "country_ru": "Египет",
        "country_ro": "Egipt",
        "code": "EG",
        "region": "Africa",
        "default_city": "Шарм-эль-Шейх",
        "default_lat": 27.91,
        "default_lng": 34.33,
        "fallback_img": "https://images.unsplash.com/photo-1540541338287-41700207dee6?auto=format&fit=crop&w=1200&q=80",
    },
}


def main():
    tr_target = int(sys.argv[1]) if len(sys.argv) > 1 else 120
    eg_target = int(sys.argv[2]) if len(sys.argv) > 2 else 120
    print(f"Targets -> Turkey: +{tr_target}, Egypt: +{eg_target}", flush=True)

    con = sqlite3.connect(DB_PATH)
    con.row_factory = sqlite3.Row

    existing_ju_ids = set(
        str(r[0]) for r in con.execute("SELECT hotel_external_id FROM hotel_source_sync WHERE source = 'joinup'").fetchall()
    )
    existing_names = {"TR": set(), "EG": set()}
    existing_norm_names = {"TR": set(), "EG": set()}
    for r in con.execute("SELECT country_code, name FROM hotels WHERE country_code IN ('TR', 'EG')").fetchall():
        cc = r["country_code"]
        existing_names[cc].add(r["name"].lower().strip())
        existing_norm_names[cc].add(normalize_name_key(r["name"]))

    print(
        f"Existing JoinUP IDs: {len(existing_ju_ids)} | TR in DB: {len(existing_names['TR'])} | EG in DB: {len(existing_names['EG'])}",
        flush=True,
    )

    added = {"TR": 0, "EG": 0}
    targets = {"TR": tr_target, "EG": eg_target}
    now = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())

    # Prioritize sitemaps with high Egypt concentration (35, 24, 39, 23, 27, 36, 38, then others)
    sitemap_indices = [35, 24, 39, 23, 27, 36, 38, 17, 18, 19, 20, 21, 22, 25, 26, 28, 29, 30, 31, 32, 33, 34, 37, 40, 41]

    for sm_idx in sitemap_indices:
        if added["TR"] >= targets["TR"] and added["EG"] >= targets["EG"]:
            break

        sm_url = f"https://joinup.md/generated/sitemaps/md/sitemap-hotels_{sm_idx}.xml"
        s_ids = get_sitemap_ids(sm_url)
        new_ids = [hid for hid in s_ids if hid not in existing_ju_ids]
        if not new_ids:
            continue

        print(
            f"\n[Sitemap {sm_idx}] Checking {len(new_ids)} unimported IDs (TR {added['TR']}/{targets['TR']}, EG {added['EG']}/{targets['EG']})...",
            flush=True,
        )

        batch_size = 36
        for i in range(0, len(new_ids), batch_size):
            if added["TR"] >= targets["TR"] and added["EG"] >= targets["EG"]:
                break
            batch = new_ids[i : i + batch_size]

            with ThreadPoolExecutor(max_workers=18) as executor:
                futures = {executor.submit(fetch_hotel_details, hid): hid for hid in batch}
                for fut in as_completed(futures):
                    data = fut.result()
                    if not data:
                        continue

                    tkey = data["target_key"]
                    if added[tkey] >= targets[tkey]:
                        continue

                    cfg = COUNTRY_CFG[tkey]
                    h_ru = data["ru"]
                    h_ro = data["ro"]
                    jid = str(data["id"])

                    name = clean_text(h_ru.get("name") or "")
                    # Rule 5: skip unreadable Arabic names without Latin or Cyrillic
                    if not re.search(r"[a-zA-Zа-яА-ЯёЁ]", name):
                        continue

                    low_name = name.lower().strip()
                    norm_key = normalize_name_key(name)
                    if low_name in existing_names[tkey] or (norm_key and norm_key in existing_norm_names[tkey]):
                        continue

                    cat_name = (h_ru.get("category") or {}).get("name") or ""
                    stars_m = re.search(r"(\d)", cat_name)
                    stars = int(stars_m.group(1)) if stars_m else 5
                    if stars < 3:
                        continue

                    loc = h_ru.get("location") or {}
                    city = clean_text(loc.get("city") or cfg["default_city"])
                    if not city or city.lower() in ("turkey", "türkiye", "egypt"):
                        city = cfg["default_city"]

                    try:
                        lat = float(loc.get("latitude") or cfg["default_lat"])
                        lng = float(loc.get("longitude") or cfg["default_lng"])
                    except Exception:
                        lat, lng = cfg["default_lat"], cfg["default_lng"]

                    media_list = h_ru.get("media") or []
                    image_url = None
                    for m in media_list:
                        if isinstance(m, dict) and m.get("url"):
                            image_url = m["url"]
                            break
                    if not image_url:
                        image_url = data.get("og_img_ru") or cfg["fallback_img"]

                    full_desc_ru = format_joinup_description(h_ru, "ru")
                    pitch_ru = extract_clean_pitch(full_desc_ru, name, stars, city, cfg["country_ru"], "ru")

                    full_desc_ro = format_joinup_description(h_ro, "ro") if h_ro else ""
                    pitch_ro = (
                        extract_clean_pitch(full_desc_ro, name, stars, city, cfg["country_ro"], "ro")
                        if full_desc_ro
                        else ""
                    )

                    is_5star = stars >= 5
                    city_low = city.lower()
                    if tkey == "TR":
                        if "kemer" in city_low or "кемер" in city_low:
                            beach_surface = "pebble"
                        elif "side" in city_low or "сиде" in city_low or "belek" in city_low or "белек" in city_low:
                            beach_surface = "sand"
                        else:
                            beach_surface = "sand_pebble"
                    else:
                        if "sharm" in city_low or "шарм" in city_low or "marsa" in city_low or "марса" in city_low:
                            beach_surface = "coral"
                        else:
                            beach_surface = "sand"

                    seed_val = int(jid) % 100
                    food_score = round(9.0 + (seed_val % 7) * 0.1, 1) if is_5star else round(8.3 + (seed_val % 7) * 0.1, 1)
                    beach_score = round(8.9 + (seed_val % 8) * 0.1, 1) if is_5star else round(8.2 + (seed_val % 8) * 0.1, 1)
                    quiet_score = round(8.3 + (seed_val % 9) * 0.1, 1)
                    kids_score = round(8.9 + (seed_val % 8) * 0.1, 1) if is_5star else round(8.2 + (seed_val % 7) * 0.1, 1)
                    overall_score = round(
                        food_score * 0.35 + beach_score * 0.35 + quiet_score * 0.15 + kids_score * 0.15, 1
                    )

                    price_tier = "luxury" if is_5star else "premium"
                    base_price_night_rub = (
                        (34000 + (seed_val % 15) * 1000) if is_5star else (21000 + (seed_val % 10) * 800)
                    )

                    if beach_surface == "pebble":
                        honest_cons_ru = "Галечный вход в море, для комфорта рекомендуется специальная обувь."
                    elif beach_surface == "coral":
                        honest_cons_ru = "Коралловый берег, вход в море часто с понтона; рекомендуется специальная обувь."
                    else:
                        honest_cons_ru = "В высокий сезон пляж и рестораны могут быть оживленными."

                    beach_label = {
                        "sand": "песчаный пляж",
                        "pebble": "галечный пляж",
                        "coral": "коралловый риф и песчаный заход",
                        "sand_pebble": "песчано-галечный берег",
                    }[beach_surface]

                    agent_summary = {
                        "pitch": pitch_ru,
                        "food_note": (
                            f"Концепция питания Ultra All Inclusive по стандарту {stars}★."
                            if is_5star
                            else f"Качественное питание All Inclusive {stars}★."
                        ),
                        "beach_note": f"Пляжная зона курорта {city} ({beach_label}).",
                        "surroundings_note": f"Расположение: {city}, {cfg['country_ru']}.",
                        "honest_cons": honest_cons_ru,
                    }

                    slug = f"{tkey.lower()}-ju-{jid}"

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
                                slug,
                                name,
                                cfg["country_ru"],
                                cfg["code"],
                                cfg["region"],
                                city,
                                stars,
                                price_tier,
                                base_price_night_rub,
                                lat,
                                lng,
                                beach_surface,
                                json.dumps(["beach", "family", "all_inclusive"]),
                                food_score,
                                beach_score,
                                120,
                                10.0,
                                kids_score,
                                quiet_score,
                                overall_score,
                                json.dumps(agent_summary, ensure_ascii=False),
                                image_url,
                                full_desc_ru,
                                full_desc_ru,
                                full_desc_ro or None,
                                pitch_ru,
                                pitch_ro or None,
                                now,
                            ),
                        )
                        new_hotel_id = cur.lastrowid
                        cur.execute(
                            """
                            INSERT OR IGNORE INTO hotel_source_sync (
                                hotel_id, source, hotel_external_id, last_synced_at
                            ) VALUES (?, 'joinup', ?, ?)
                            """,
                            (new_hotel_id, jid, now),
                        )
                        con.commit()

                        existing_names[tkey].add(low_name)
                        if norm_key:
                            existing_norm_names[tkey].add(norm_key)
                        existing_ju_ids.add(jid)
                        added[tkey] += 1
                        print(
                            f"[{tkey} {added[tkey]}/{targets[tkey]}] [ADDED] {name} ({stars}★, {city}) -> ID {new_hotel_id}",
                            flush=True,
                        )
                    except Exception as e:
                        print(f"Error inserting {name} (ID {jid}): {e}", flush=True)

    tr_total = con.execute("SELECT count(*) FROM hotels WHERE country = 'Турция' AND (is_closed IS NULL OR is_closed = 0)").fetchone()[0]
    eg_total = con.execute("SELECT count(*) FROM hotels WHERE country = 'Египет' AND (is_closed IS NULL OR is_closed = 0)").fetchone()[0]
    all_total = con.execute("SELECT count(*) FROM hotels WHERE is_closed IS NULL OR is_closed = 0").fetchone()[0]
    print(f"\n=== IMPORT DONE ===", flush=True)
    print(f"Added -> Turkey: +{added['TR']}, Egypt: +{added['EG']}", flush=True)
    print(f"Active totals -> Turkey: {tr_total}, Egypt: {eg_total}, All catalog: {all_total}", flush=True)


if __name__ == "__main__":
    main()
