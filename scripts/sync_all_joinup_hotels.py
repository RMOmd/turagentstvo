import urllib.request, re, json, time, sqlite3
from concurrent.futures import ThreadPoolExecutor, as_completed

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
        if isinstance(x, dict) and 'media' in x and 'location' in x:
            raw_hotel = x
            break
    if not raw_hotel:
        return None
    return resolve(raw_hotel)

def decode_html_entities(s):
    if not s:
        return ''
    entities = {
        '&nbsp;': ' ', '&amp;': '&', '&ndash;': '–', '&mdash;': '—',
        '&laquo;': '«', '&raquo;': '»', '&quot;': '"', '&#39;': "'",
        '&deg;': '°', '&sup2;': '²', '&hellip;': '...'
    }
    for k, v in entities.items():
        s = s.replace(k, v)
    return s

def format_joinup_description(h, lang='ru'):
    sections = []
    
    # 1. Descriptions
    desc_texts = []
    descs = h.get('descriptions')
    if isinstance(descs, list):
        for d in descs:
            if isinstance(d, dict):
                t = d.get('text') or d.get('description') or ''
                t = re.sub(r'<[^>]+>', ' ', t).strip()
                t = re.sub(r'\s+', ' ', t)
                if t:
                    desc_texts.append(t)
    elif isinstance(descs, dict):
        t = descs.get('description') or descs.get('short_description') or ''
        t = re.sub(r'<[^>]+>', ' ', t).strip()
        t = re.sub(r'\s+', ' ', t)
        if t:
            desc_texts.append(t)
            
    header_overview = 'Despre hotel:' if lang == 'ro' else 'Об отеле:'
    if desc_texts:
        sections.append(f"{header_overview}\n" + '\n\n'.join(desc_texts))
        
    # 2. Advantages
    advs = h.get('advantages')
    if isinstance(advs, list) and advs:
        items = []
        for a in advs:
            if isinstance(a, dict):
                nm = a.get('name') or a.get('title') or a.get('description') or ''
                nm = nm.strip()
                if nm:
                    items.append(nm)
        if items:
            hdr = 'Avantaje:' if lang == 'ro' else 'Преимущества:'
            sections.append(f"{hdr}\n" + '\n'.join([f"• {it}" for it in items]))
            
    # 3. Rooms
    apts = h.get('apartments')
    if isinstance(apts, list) and apts:
        rooms = []
        for r in apts:
            if isinstance(r, dict):
                nm = (r.get('name') or '').strip()
                ds = (r.get('description') or '').strip()
                ds = re.sub(r'<[^>]+>', ' ', ds).strip()
                ds = re.sub(r'\s+', ' ', ds)
                if nm:
                    rooms.append(f"• {nm}: {ds}" if ds else f"• {nm}")
        if rooms:
            hdr = 'Camere:' if lang == 'ro' else 'Номера:'
            sections.append(f"{hdr}\n" + '\n'.join(rooms))
            
    # 4. Meal
    meals = []
    mc = h.get('meal_concept')
    if isinstance(mc, list):
        for m in mc:
            if isinstance(m, dict) and m.get('name'):
                ds = (m.get('description') or '').strip()
                ds = re.sub(r'<[^>]+>', ' ', ds)
                meals.append(f"• {m['name']}: {ds}" if ds else f"• {m['name']}")
    ms = h.get('meal_services')
    if isinstance(ms, list):
        for m in ms:
            if isinstance(m, dict) and m.get('name'):
                val = m.get('value') or ''
                meals.append(f"• {m['name']}: {val}" if val else f"• {m['name']}")
    if meals:
        hdr = 'Mâncare & servicii:' if lang == 'ro' else 'Питание и рестораны:'
        sections.append(f"{hdr}\n" + '\n'.join(meals))
        
    # 5. Infrastructure / services
    srv = []
    services = h.get('services')
    if isinstance(services, list):
        for s in services:
            if isinstance(s, dict):
                if isinstance(s.get('items'), list):
                    for it in s['items']:
                        if isinstance(it, dict) and it.get('name'):
                            v = it.get('value') or ''
                            srv.append(f"• {it['name']}: {v}" if v else f"• {it['name']}")
                elif s.get('name'):
                    srv.append(f"• {s['name']}")
    if srv:
        hdr = 'Infrastructură & servicii:' if lang == 'ro' else 'Инфраструктура и услуги:'
        sections.append(f"{hdr}\n" + '\n'.join(srv[:35]))
        
    # 6. Additional
    ai = h.get('additional_info')
    if isinstance(ai, list):
        info = []
        for i in ai:
            if isinstance(i, dict) and i.get('name') and i.get('value'):
                info.append(f"• {i['name']}: {i['value']}")
        if info:
            hdr = 'Suplimentar:' if lang == 'ro' else 'Дополнительно:'
            sections.append(f"{hdr}\n" + '\n'.join(info))
            
    return decode_html_entities('\n\n'.join(sections).strip())

def extract_clean_pitch(full_desc, name, stars, city, country):
    lines = [l.strip() for l in full_desc.split('\n') if l.strip() and not l.strip().endswith(':') and not l.strip().startswith('•')]
    first_block = lines[0] if lines else f"{name} ({stars}★) — отель в {city}, {country}."
    sentences = re.split(r'(?<=[.!?])\s+', first_block)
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
    res = ' '.join(picked).strip()
    if res and res[-1] not in '.!?':
        if len(res) > 280:
            last_sp = res[:280].rfind(' ')
            res = (res[:last_sp] if last_sp > 60 else res[:280]).rstrip(' ,;:-') + '.'
        else:
            res += '.'
    return re.sub(r'\.{2,}$', '.', res)

def scrape_hotel_pair(joinup_id):
    url_ru = f"https://joinup.md/ru/hotel/{joinup_id}"
    req_ru = urllib.request.Request(url_ru, headers={'User-Agent': 'Mozilla/5.0'})
    arr_ru, arr_ro = None, None
    try:
        with urllib.request.urlopen(req_ru, timeout=12) as resp:
            html_ru = resp.read().decode('utf-8')
        m_ru = re.search(r'<script type="application/json"[^>]*id="__NUXT_DATA__"[^>]*>([\s\S]*?)</script>', html_ru)
        if m_ru:
            arr_ru = json.loads(m_ru.group(1))
    except Exception:
        return None

    if not arr_ru:
        return None
    hotel_ru = decode_nuxt_array(arr_ru)
    if not hotel_ru:
        return None

    try:
        url_ro = f"https://joinup.md/ro/hotel/{joinup_id}"
        req_ro = urllib.request.Request(url_ro, headers={'User-Agent': 'Mozilla/5.0'})
        with urllib.request.urlopen(req_ro, timeout=12) as resp:
            html_ro = resp.read().decode('utf-8')
        m_ro = re.search(r'<script type="application/json"[^>]*id="__NUXT_DATA__"[^>]*>([\s\S]*?)</script>', html_ro)
        if m_ro:
            arr_ro = json.loads(m_ro.group(1))
    except Exception:
        pass

    hotel_ro = decode_nuxt_array(arr_ro) if arr_ro else None
    return hotel_ru, hotel_ro

COUNTRY_MAP = {
    'Egypt': 'Египет', 'Turkey': 'Турция', 'Türkiye': 'Турция', 'Greece': 'Греция',
    'Cyprus': 'Кипр', 'Tunisia': 'Тунис', 'UAE': 'ОАЭ', 'United Arab Emirates': 'ОАЭ',
    'Tanzania': 'Танзания', 'Thailand': 'Таиланд', 'Maldives': 'Мальдивы', 'Italy': 'Италия',
    'Spain': 'Испания', 'Bulgaria': 'Болгария', 'Montenegro': 'Черногория', 'France': 'Франция',
    'Georgia': 'Грузия', 'Jordan': 'Иордания'
}

def main():
    con = sqlite3.connect('data/aeroroute.db')
    con.row_factory = sqlite3.Row

    # Step 1: Update existing 214 JoinUP hotels
    linked = con.execute("""
        SELECT h.id, h.name, h.stars, h.city, h.country, s.hotel_external_id 
        FROM hotels h 
        JOIN hotel_source_sync s ON h.id = s.hotel_id 
        WHERE s.source = 'joinup' AND (h.is_closed IS NULL OR h.is_closed = 0)
    """).fetchall()

    print(f"=== STEP 1: Updating {len(linked)} already linked JoinUP hotels ===")

    success_count = 0
    now = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())

    def update_one(row):
        jid = row['hotel_external_id']
        hid = row['id']
        pair = scrape_hotel_pair(jid)
        if not pair:
            return None
        h_ru, h_ro = pair
        desc_ru = format_joinup_description(h_ru, 'ru')
        desc_ro = format_joinup_description(h_ro, 'ro') if h_ro else None
        pitch_ru = extract_clean_pitch(desc_ru, row['name'], row['stars'], row['city'], row['country'])
        pitch_ro = extract_clean_pitch(desc_ro, row['name'], row['stars'], row['city'], row['country']) if desc_ro else None

        # Media image
        media_img = None
        if h_ru.get('media'):
            for m in h_ru['media']:
                if isinstance(m, dict) and m.get('url'):
                    media_img = m['url']
                    break

        return (hid, row['name'], desc_ru, desc_ro, pitch_ru, pitch_ro, media_img)

    with ThreadPoolExecutor(max_workers=8) as executor:
        futures = {executor.submit(update_one, r): r for r in linked}
        idx = 0
        for f in as_completed(futures):
            idx += 1
            res = f.result()
            if res:
                hid, name, desc_ru, desc_ro, pitch_ru, pitch_ro, media_img = res
                
                # Fetch existing summary
                cur = con.execute("SELECT agent_summary, image_url FROM hotels WHERE id = ?", (hid,)).fetchone()
                summary = json.loads(cur['agent_summary']) if cur and cur['agent_summary'] else {}
                summary['pitch'] = pitch_ru
                
                con.execute("""
                    UPDATE hotels SET
                        full_description = ?,
                        full_description_ru = ?,
                        full_description_ro = COALESCE(?, full_description_ro),
                        pitch_ru = ?,
                        pitch_ro = COALESCE(?, pitch_ro),
                        image_url = COALESCE(?, image_url),
                        agent_summary = ?,
                        updated_at = ?
                    WHERE id = ?
                """, (
                    desc_ru, desc_ru, desc_ro, pitch_ru, pitch_ro,
                    media_img, json.dumps(summary, ensure_ascii=False),
                    now, hid
                ))
                con.execute("UPDATE hotel_source_sync SET last_synced_at = ? WHERE hotel_id = ? AND source = 'joinup'", (now, hid))
                success_count += 1
                if idx % 25 == 0 or idx == len(linked):
                    print(f"[{idx}/{len(linked)}] Updated #{hid} {name} (Desc RU: {len(desc_ru)} chars, RO: {len(desc_ro) if desc_ro else 0} chars)")

    con.commit()
    print(f"=== Successfully updated {success_count}/{len(linked)} existing JoinUP hotels! ===\n")

    # Step 2: Match unlinked stub hotels from JoinUP sitemaps
    stub_hotels = con.execute("""
        SELECT id, name, country, city, stars 
        FROM hotels 
        WHERE (is_closed IS NULL OR is_closed = 0) 
          AND (length(full_description) < 550 OR full_description LIKE '%— курортный отель в%')
    """).fetchall()

    print(f"=== STEP 2: Searching JoinUP matches for {len(stub_hotels)} stub hotels ===")

    # Load candidate IDs from sitemaps
    sitemaps = [
        'https://joinup.md/generated/sitemaps/md/sitemap-hotels_1.xml',
        'https://joinup.md/generated/sitemaps/md/sitemap-hotels_2.xml',
        'https://joinup.md/generated/sitemaps/md/sitemap-hotels_3.xml',
        'https://joinup.md/generated/sitemaps/md/sitemap-hotels_4.xml',
    ]
    all_sitemap_ids = []
    for sm_url in sitemaps:
        try:
            req = urllib.request.Request(sm_url, headers={'User-Agent': 'Mozilla/5.0'})
            with urllib.request.urlopen(req, timeout=15) as resp:
                xml = resp.read().decode('utf-8')
                ids = re.findall(r'/hotel/(\d+)', xml)
                all_sitemap_ids.extend(ids)
        except Exception as e:
            print("Sitemap error:", sm_url, e)

    unique_candidate_ids = list(dict.fromkeys(all_sitemap_ids))
    # Exclude already linked IDs
    already_linked_ids = set(r['hotel_external_id'] for r in linked)
    unlinked_candidate_ids = [cid for cid in unique_candidate_ids if cid not in already_linked_ids]
    print(f"Found {len(unlinked_candidate_ids)} candidate JoinUP hotel IDs to match against stub hotels.")

    # Build clean name map of stub hotels
    # Clean name: remove resort, hotel, spa, beach, &, etc.
    def normalize_name(n):
        return re.sub(r'\s*(hotel|resort|spa|&|beach|club|\d\*)\s*', ' ', n.lower()).strip()

    stubs_by_norm = {}
    for sh in stub_hotels:
        norm = normalize_name(sh['name'])
        if len(norm) >= 4:
            stubs_by_norm[norm] = sh

    matched_count = 0

    def check_candidate(cid):
        pair = scrape_hotel_pair(cid)
        if not pair:
            return None
        h_ru, h_ro = pair
        name = h_ru.get('name')
        if not name:
            return None
        loc = h_ru.get('location') or {}
        country_en = loc.get('country') or ''
        country_ru = COUNTRY_MAP.get(country_en, country_en)
        
        c_norm = normalize_name(name)
        # Check matching against stubs
        for s_norm, sh in stubs_by_norm.items():
            if (s_norm in c_norm or c_norm in s_norm) and (sh['country'] == country_ru or not country_ru):
                return (sh, cid, h_ru, h_ro)
        return None

    # Check candidates in parallel up to 200 candidates
    batch_candidates = unlinked_candidate_ids[:300]
    with ThreadPoolExecutor(max_workers=8) as executor:
        futures = {executor.submit(check_candidate, cid): cid for cid in batch_candidates}
        for f in as_completed(futures):
            res = f.result()
            if res:
                sh, cid, h_ru, h_ro = res
                hid = sh['id']
                desc_ru = format_joinup_description(h_ru, 'ru')
                desc_ro = format_joinup_description(h_ro, 'ro') if h_ro else None
                pitch_ru = extract_clean_pitch(desc_ru, sh['name'], sh['stars'], sh['city'], sh['country'])
                pitch_ro = extract_clean_pitch(desc_ro, sh['name'], sh['stars'], sh['city'], sh['country']) if desc_ro else None

                media_img = None
                if h_ru.get('media'):
                    for m in h_ru['media']:
                        if isinstance(m, dict) and m.get('url'):
                            media_img = m['url']
                            break

                cur = con.execute("SELECT agent_summary, image_url FROM hotels WHERE id = ?", (hid,)).fetchone()
                summary = json.loads(cur['agent_summary']) if cur and cur['agent_summary'] else {}
                summary['pitch'] = pitch_ru

                con.execute("""
                    UPDATE hotels SET
                        full_description = ?,
                        full_description_ru = ?,
                        full_description_ro = COALESCE(?, full_description_ro),
                        pitch_ru = ?,
                        pitch_ro = COALESCE(?, pitch_ro),
                        image_url = COALESCE(?, image_url),
                        agent_summary = ?,
                        updated_at = ?
                    WHERE id = ?
                """, (
                    desc_ru, desc_ru, desc_ro, pitch_ru, pitch_ro,
                    media_img, json.dumps(summary, ensure_ascii=False),
                    now, hid
                ))
                con.execute("INSERT OR REPLACE INTO hotel_source_sync (hotel_id, source, hotel_external_id, last_synced_at) VALUES (?, 'joinup', ?, ?)", (hid, cid, now))
                matched_count += 1
                print(f"[MATCHED] #{hid} {sh['name']} -> JoinUP {cid} ({h_ru.get('name')})")

    con.commit()
    print(f"\n=== Sync Complete! Total updated existing: {success_count}, Newly matched: {matched_count} ===")

if __name__ == '__main__':
    main()
