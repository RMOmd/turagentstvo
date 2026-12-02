import urllib.request, re

html = urllib.request.urlopen(urllib.request.Request('https://joinup.md/ru/search-tour', headers={'User-Agent': 'Mozilla/5.0'}), timeout=12).read().decode('utf-8', errors='ignore')
js_urls = sorted(set(re.findall(r'/_nuxt/[a-zA-Z0-9._-]+\.js', html)))
print(f"Search-tour Nuxt JS chunks: {len(js_urls)}")
for j in js_urls:
    try:
        js = urllib.request.urlopen(urllib.request.Request('https://joinup.md' + j, headers={'User-Agent': 'Mozilla/5.0'}), timeout=6).read().decode('utf-8', errors='ignore')
        if 'hotelSearch' in js or 'hotels' in js and '/api/' in js:
            matches = re.findall(r'["\']([^"\']*(?:hotel|search|dest|country)[^"\']*)["\']', js)
            api_matches = [m for m in matches if '/' in m and len(m) < 80]
            if api_matches:
                print(f"{j}: {sorted(set(api_matches))[:15]}")
    except Exception:
        pass
