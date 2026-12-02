import urllib.request, re, json, time, sqlite3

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

def scrape_hotel(joinup_id):
    # Fetch RU
    url_ru = f"https://joinup.md/ru/hotel/{joinup_id}"
    req_ru = urllib.request.Request(url_ru, headers={'User-Agent': 'Mozilla/5.0'})
    with urllib.request.urlopen(req_ru, timeout=12) as resp:
        html_ru = resp.read().decode('utf-8')
    m_ru = re.search(r'<script type="application/json"[^>]*id="__NUXT_DATA__"[^>]*>([\s\S]*?)</script>', html_ru)
    if not m_ru:
        return None
    arr_ru = json.loads(m_ru.group(1))
    hotel_ru = decode_nuxt_array(arr_ru)
    if not hotel_ru:
        return None
        
    # Fetch RO
    hotel_ro = None
    try:
        url_ro = f"https://joinup.md/ro/hotel/{joinup_id}"
        req_ro = urllib.request.Request(url_ro, headers={'User-Agent': 'Mozilla/5.0'})
        with urllib.request.urlopen(req_ro, timeout=12) as resp:
            html_ro = resp.read().decode('utf-8')
        m_ro = re.search(r'<script type="application/json"[^>]*id="__NUXT_DATA__"[^>]*>([\s\S]*?)</script>', html_ro)
        if m_ro:
            arr_ro = json.loads(m_ro.group(1))
            hotel_ro = decode_nuxt_array(arr_ro)
    except Exception as e:
        pass
        
    return hotel_ru, hotel_ro

print('Definitions loaded successfully.')
