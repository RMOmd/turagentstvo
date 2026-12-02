import sqlite3, json, re

con = sqlite3.connect('data/aeroroute.db')
con.row_factory = sqlite3.Row
rows = con.execute('SELECT id, name, agent_summary, full_description, full_description_ro, pitch_ru, pitch_ro, pitch_en FROM hotels').fetchall()

updated_count = 0
repaired_hotels = []

for r in rows:
    summary = json.loads(r['agent_summary']) if r['agent_summary'] else {}
    pitch = summary.get('pitch', '') or ''
    full = r['full_description'] or ''
    
    needs_repair = pitch.endswith('...') or (r['pitch_ru'] and r['pitch_ru'].endswith('...')) or (r['pitch_ro'] and r['pitch_ro'].endswith('...'))
    if not needs_repair:
        continue

    # Attempt to complete the pitch from full_description
    clean_pitch = pitch.rstrip('.')
    parts = clean_pitch.split('.')
    complete_parts = [p.strip() for p in parts[:-1] if p.strip()]
    frag = parts[-1].strip()
    
    completed_sentence = None
    if frag and len(frag) >= 8:
        search_probe = frag[:min(25, len(frag))]
        idx = full.find(search_probe)
        if idx != -1:
            end_m = re.search(r'[.!?](\s|$|\n)', full[idx:])
            if end_m:
                completed_sentence = full[idx:idx + end_m.start() + 1].strip()
                completed_sentence = re.sub(r'\s+', ' ', completed_sentence)
                
    if completed_sentence:
        candidate = ('. '.join(complete_parts) + ('. ' if complete_parts else '') + completed_sentence).strip()
        if len(candidate) <= 340 or not complete_parts:
            final_pitch = candidate
        else:
            final_pitch = ('. '.join(complete_parts) + '.').strip()
    elif complete_parts:
        final_pitch = ('. '.join(complete_parts) + '.').strip()
    else:
        final_pitch = frag + '.'
        
    final_pitch = re.sub(r'\.{2,}$', '.', final_pitch).strip()
    if not final_pitch.endswith(('.', '!', '?')):
        final_pitch += '.'

    summary['pitch'] = final_pitch
    new_summary_str = json.dumps(summary, ensure_ascii=False)
    
    # Invalidate stale pitch_ro and pitch_en if they ended with ... or were cached from old pitch
    new_pitch_ro = None if (r['pitch_ro'] and r['pitch_ro'].endswith('...')) else r['pitch_ro']
    new_pitch_en = None if (r['pitch_en'] and r['pitch_en'].endswith('...')) else r['pitch_en']
    new_pitch_ru = final_pitch if r['pitch_ru'] else None

    # For hotel 369 specifically, if full_description_ro is present, we can also extract clean RO pitch
    if r['id'] == 369 and r['full_description_ro']:
        ro_full = r['full_description_ro']
        # Extract first 2 complete sentences
        ro_sentences = re.split(r'(?<=[.!?])\s+', ro_full.replace('Despre hotel:\n', '').strip())
        if len(ro_sentences) >= 2:
            new_pitch_ro = (ro_sentences[0] + ' ' + ro_sentences[1]).strip()
        elif ro_sentences:
            new_pitch_ro = ro_sentences[0].strip()

    con.execute('''
        UPDATE hotels 
        SET agent_summary = ?, pitch_ru = ?, pitch_ro = ?, pitch_en = ?
        WHERE id = ?
    ''', (new_summary_str, new_pitch_ru, new_pitch_ro, new_pitch_en, r['id']))
    
    updated_count += 1
    repaired_hotels.append((r['id'], r['name'], final_pitch))

con.commit()
print(f'Successfully repaired {updated_count} hotels in database.')

# Verify hotel 369
r369 = con.execute('SELECT id, name, pitch_ru, pitch_ro, agent_summary FROM hotels WHERE id = 369').fetchone()
print('\n=== Hotel #369 Verification ===')
print('Name:', r369['name'])
print('pitch_ru:', r369['pitch_ru'])
print('pitch_ro:', r369['pitch_ro'])
print('agent_summary.pitch:', json.loads(r369['agent_summary'])['pitch'])
