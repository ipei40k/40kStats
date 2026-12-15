// Carga las facciones desde un ZIP o desde ficheros JSON sueltos, elegidos a
// mano con el selector de archivos nativo (sin fetch, sin servidor, sin líos
// de CORS). Una vez cargados se guardan en localStorage para no tener que
// reseleccionarlos cada vez que abres la app; solo hace falta volver a
// cargarlos cuando haya datos nuevos.

var FACTIONS = [];
var STORAGE_KEY = '40kdice_factions_v1';

function read_file_as_text(file) {
    return new Promise(function(resolve, reject) {
        var reader = new FileReader();
        reader.onload = function() { resolve(reader.result); };
        reader.onerror = function() { reject(reader.error); };
        reader.readAsText(file);
    });
}

function read_file_as_buffer(file) {
    return new Promise(function(resolve, reject) {
        var reader = new FileReader();
        reader.onload = function() { resolve(reader.result); };
        reader.onerror = function() { reject(reader.error); };
        reader.readAsArrayBuffer(file);
    });
}

// ---------- Lectura de ZIP ----------
// Lector mínimo de ZIP: recorre el directorio central y descomprime cada .json
// con DecompressionStream('deflate-raw'), que ya traen Safari (iOS 16.4+),
// Chrome y Firefox. Así basta con elegir el ZIP descargado, sin descomprimirlo.

function unzip_json_files(buffer) {
    var view = new DataView(buffer);
    var bytes = new Uint8Array(buffer);
    var decoder = new TextDecoder('utf-8');

    // Fin del directorio central: firma 0x06054b50, buscada desde el final.
    var eocd = -1;
    for (var i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
        if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) return Promise.reject(new Error('El fichero no parece un ZIP válido.'));

    var count = view.getUint16(eocd + 10, true);
    var pos = view.getUint32(eocd + 16, true);
    var entries = [];
    for (var n = 0; n < count; n++) {
        if (view.getUint32(pos, true) !== 0x02014b50) break;
        var method = view.getUint16(pos + 10, true);
        var compSize = view.getUint32(pos + 20, true);
        var nameLen = view.getUint16(pos + 28, true);
        var extraLen = view.getUint16(pos + 30, true);
        var commentLen = view.getUint16(pos + 32, true);
        var localOffset = view.getUint32(pos + 42, true);
        var name = decoder.decode(bytes.subarray(pos + 46, pos + 46 + nameLen));
        pos += 46 + nameLen + extraLen + commentLen;

        var base = name.split('/').pop();
        if (!/\.json$/i.test(base) || base.indexOf('._') === 0 || name.indexOf('__MACOSX') === 0) continue;

        var localNameLen = view.getUint16(localOffset + 26, true);
        var localExtraLen = view.getUint16(localOffset + 28, true);
        var start = localOffset + 30 + localNameLen + localExtraLen;
        entries.push({ name: base, method: method, data: bytes.subarray(start, start + compSize) });
    }

    return Promise.all(entries.map(function(entry) {
        if (entry.method === 0) {
            return Promise.resolve({ name: entry.name, text: decoder.decode(entry.data) });
        }
        if (entry.method !== 8) {
            return Promise.reject(new Error('Compresión no soportada en ' + entry.name));
        }
        if (typeof DecompressionStream === 'undefined') {
            return Promise.reject(new Error('Este navegador no sabe abrir ZIP. Descomprímelo y elige los .json.'));
        }
        var stream = new Blob([entry.data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
        return new Response(stream).text().then(function(text) {
            return { name: entry.name, text: text };
        });
    }));
}

// ---------- Normalización de facciones ----------
// Acepta tres formatos de entrada:
//  A) formato reducido propio de esta app: {name, units:[{name, profiles, weapons}]}
//  B) JSON antiguo de War Organ (2.x y anteriores):
//     {Name, Units:[{Name, StatLines:[...], Weapons:[{IsMelee, Weapons:[...]}]}]}
//  C) JSON de War Organ 3.x (el del ZIP de IRONBUILT):
//     {Name, Units:[{Id, StatLines:[{StatName, Stats:[{Id, Value}]}],
//                    Weapons:[{Id, DisplayName, Weapons:[{Id, DisplayName, Stats:[{Id, Value}]}]}]}]}
// Los formatos B y C se convierten al A sobre la marcha.

function clean_num(val) {
    if (val === null || val === undefined) return null;
    var s = String(val).trim().replace(/["“”]/g, '').replace(/\+/g, '').replace(/\n/g, '');
    return /^-?\d+$/.test(s) ? parseInt(s, 10) : null;
}

function clean_dice(val) {
    if (val === null || val === undefined) return null;
    var s = String(val).trim().replace(/["“”]/g, '').replace(/\n/g, '').replace(/\s+/g, '');
    if (/^\d+$/.test(s)) return s;
    if (/^\d*[dD]\d+(\+\d+)?$/.test(s)) return s;
    return null;
}

function is_raw_format(data) {
    return data && typeof data === 'object' && Array.isArray(data.Units) && typeof data.Name === 'string';
}

function normalize_raw_faction(data) {
    var units = (data.Units || []).map(function(u) {
        var name = (u.Name || '').trim();

        var profiles = (u.StatLines || []).map(function(sl) {
            var invuln = null;
            if (sl.InvulSave) invuln = clean_num(sl.InvulSave.Save);
            return {
                name: sl.StatName || name,
                t: clean_num(sl.Toughness),
                save: clean_num(sl.Save),
                invuln: invuln,
                wounds: clean_num(sl.Wounds),
            };
        });

        var weapons = [];
        (u.Weapons || []).forEach(function(grp) {
            var isMelee = !!grp.IsMelee;
            (grp.Weapons || []).forEach(function(w) {
                var wname = (w.Name || '').trim();
                if (!wname) return;
                var tohitRaw = w.ToHit;
                var tohit = (tohitRaw && String(tohitRaw).indexOf('N/A') !== -1) ? null : clean_num(tohitRaw);
                weapons.push({
                    name: wname,
                    melee: isMelee,
                    attacks: clean_dice(w.Attacks),
                    toHit: tohit,
                    s: clean_num(w.Strength),
                    ap: clean_num(w.AP),
                    d: clean_dice(w.Damage),
                });
            });
        });

        return { name: name, profiles: profiles, weapons: weapons };
    }).filter(function(u) { return u.name; });

    return { name: data.Name, units: units };
}

function is_wo3_format(data) {
    if (!is_raw_format(data)) return false;
    return data.Units.some(function(u) {
        return (u.StatLines || []).some(function(sl) { return Array.isArray(sl.Stats); });
    });
}

// Valor de una característica en una lista [{Id, Value}], sin distinguir mayúsculas.
function wo3_stat(stats, id) {
    var wanted = id.toUpperCase();
    var found = (stats || []).find(function(s) {
        return s && String(s.Id || '').toUpperCase() === wanted;
    });
    return found ? found.Value : null;
}

function normalize_wo3_faction(data) {
    var units = (data.Units || []).map(function(u) {
        var name = String(u.Id || u.Name || '').trim();

        var profiles = (u.StatLines || []).map(function(sl) {
            return {
                name: sl.StatName || name,
                t: clean_num(wo3_stat(sl.Stats, 'T')),
                save: clean_num(wo3_stat(sl.Stats, 'Sv')),
                invuln: clean_num(wo3_stat(sl.Stats, 'InSv')),
                wounds: clean_num(wo3_stat(sl.Stats, 'W')),
            };
        });

        var weapons = [];
        (u.Weapons || []).forEach(function(grp) {
            var groupMelee = /melee/i.test(String(grp.Id || '') + ' ' + String(grp.DisplayName || ''));
            (grp.Weapons || []).forEach(function(w) {
                var wname = String(w.DisplayName || w.Id || '').trim();
                if (!wname) return;
                var ws = wo3_stat(w.Stats, 'WS');
                var bs = wo3_stat(w.Stats, 'BS');
                var isMelee = groupMelee || ws != null || /melee/i.test(String(wo3_stat(w.Stats, 'Range') || ''));
                var tohitRaw = (ws != null) ? ws : bs;
                weapons.push({
                    name: wname,
                    melee: isMelee,
                    attacks: clean_dice(wo3_stat(w.Stats, 'A')),
                    toHit: clean_num(tohitRaw),
                    s: clean_num(wo3_stat(w.Stats, 'S')),
                    ap: clean_num(wo3_stat(w.Stats, 'AP')),
                    d: clean_dice(wo3_stat(w.Stats, 'D')),
                });
            });
        });

        return { name: name, profiles: profiles, weapons: weapons };
    }).filter(function(u) { return u.name; });

    return { name: data.Name, units: units };
}

function normalize_faction(data) {
    if (is_wo3_format(data)) {
        return normalize_wo3_faction(data);
    }
    if (is_raw_format(data)) {
        return normalize_raw_faction(data);
    }
    return data;
}

// Solo vale lo que tenga nombre y alguna unidad (así se descartan ficheros
// como DataSetInfo.json o DataSetDefinition.json que vienen en el ZIP).
function is_valid_faction(f) {
    return f && typeof f.name === 'string' && f.name && Array.isArray(f.units) && f.units.length > 0;
}

// Convierte una lista de {name, text} en facciones, ignorando lo que no lo sea.
function parse_faction_texts(items) {
    return items.map(function(item) {
        try {
            var faction = normalize_faction(JSON.parse(item.text));
            if (!is_valid_faction(faction)) return null;
            // Los ficheros «X Legends.json» o «X Allies.json» llevan dentro el
            // mismo nombre que «X.json»: se usa el del fichero para distinguirlos.
            var base = item.name.replace(/\.json$/i, '').trim();
            var lowerBase = base.toLowerCase(), lowerName = faction.name.toLowerCase();
            if (lowerBase !== lowerName && lowerBase.indexOf(lowerName) === 0) {
                faction.name = base;
            }
            return faction;
        } catch (e) {
            console.error('JSON inválido en ' + item.name, e);
            return null;
        }
    }).filter(function(f) { return f != null; });
}

function load_factions_from_files(fileList) {
    var all = Array.prototype.slice.call(fileList);
    var zips = all.filter(function(file) { return /\.zip$/i.test(file.name); });
    var jsons = all.filter(function(file) { return /\.json$/i.test(file.name); });
    if (zips.length === 0 && jsons.length === 0) {
        set_status('No se encontró ningún .zip ni .json en lo seleccionado.');
        return Promise.resolve();
    }
    set_status('Cargando...');

    var promises = jsons.map(function(file) {
        return read_file_as_text(file).then(function(text) {
            return [{ name: file.name, text: text }];
        });
    }).concat(zips.map(function(file) {
        return read_file_as_buffer(file).then(unzip_json_files);
    }));

    return Promise.all(promises).then(function(lists) {
        var items = [].concat.apply([], lists);
        var factions = parse_faction_texts(items);
        if (factions.length === 0) {
            set_status('No se encontró ninguna facción en lo seleccionado.');
            return;
        }
        factions.sort(function(a, b) { return a.name.localeCompare(b.name); });
        FACTIONS = factions;
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(FACTIONS));
        } catch (e) {
            console.warn('No se pudo cachear en localStorage', e);
        }
        refresh_faction_selects();
        set_status(faction_summary(FACTIONS));
    }).catch(function(e) {
        console.error(e);
        set_status('Error al cargar: ' + e.message);
    });
}

function faction_summary(factions, cached) {
    var text = factions.length + ' facción(es) cargada(s)';
    if (cached) text += ' (guardadas de la última vez)';
    if (factions.length <= 8) {
        text += ': ' + factions.map(function(f) { return f.name; }).join(', ');
    }
    return text + '.';
}

function try_load_cached_factions() {
    try {
        var cached = localStorage.getItem(STORAGE_KEY);
        if (cached) {
            FACTIONS = JSON.parse(cached).filter(is_valid_faction);
            refresh_faction_selects();
            set_status(faction_summary(FACTIONS, true));
        } else {
            set_status('Descarga el ZIP de facciones y cárgalo con el botón «Cargar ZIP o .json».');
        }
    } catch (e) {
        console.warn('No se pudo leer la caché', e);
    }
}

function set_status(text) {
    var el = document.getElementById('faction_status');
    if (el) el.textContent = text;
}

function refresh_faction_selects() {
    fill_faction_select(document.getElementById('atk_faction'));
    fill_faction_select(document.getElementById('def_faction'));
}

function clear_select(select, placeholder) {
    select.innerHTML = '';
    var opt = document.createElement('option');
    opt.value = '';
    opt.textContent = placeholder;
    select.appendChild(opt);
}

function fill_faction_select(select) {
    clear_select(select, '-- Elige facción --');
    FACTIONS.forEach(function(faction, idx) {
        var opt = document.createElement('option');
        opt.value = idx;
        opt.textContent = faction.name;
        select.appendChild(opt);
    });
}

function find_unit(faction, unitName) {
    return faction.units.find(function(u) { return u.name === unitName; });
}

// ---------- Attacker: Faction -> Unit -> Weapon ----------

function atk_faction_changed() {
    var factionSel = document.getElementById('atk_faction');
    var unitSel = document.getElementById('atk_unit');
    var weaponSel = document.getElementById('atk_weapon');
    clear_select(unitSel, '-- Elige unidad --');
    clear_select(weaponSel, '-- Elige arma --');

    var faction = FACTIONS[factionSel.value];
    if (!faction) return;

    faction.units.forEach(function(unit) {
        if (!unit.weapons || unit.weapons.length === 0) return;
        var opt = document.createElement('option');
        opt.value = unit.name;
        opt.textContent = unit.name;
        unitSel.appendChild(opt);
    });
}

function atk_unit_changed() {
    var factionSel = document.getElementById('atk_faction');
    var unitSel = document.getElementById('atk_unit');
    var weaponSel = document.getElementById('atk_weapon');
    clear_select(weaponSel, '-- Elige arma --');

    var faction = FACTIONS[factionSel.value];
    if (!faction) return;
    var unit = find_unit(faction, unitSel.value);
    if (!unit) return;

    unit.weapons.forEach(function(weapon, idx) {
        var opt = document.createElement('option');
        opt.value = idx;
        var prefix = weapon.melee ? '[CC] ' : '[Dist] ';
        opt.textContent = prefix + weapon.name;
        weaponSel.appendChild(opt);
    });
}

function atk_weapon_changed() {
    var factionSel = document.getElementById('atk_faction');
    var unitSel = document.getElementById('atk_unit');
    var weaponSel = document.getElementById('atk_weapon');

    var faction = FACTIONS[factionSel.value];
    if (!faction) return;
    var unit = find_unit(faction, unitSel.value);
    if (!unit) return;
    var weapon = unit.weapons[weaponSel.value];
    if (!weapon) return;

    if (weapon.attacks != null) document.getElementById('attacks').value = weapon.attacks;
    document.getElementById('bs').value = (weapon.toHit != null) ? weapon.toHit : '';
    if (weapon.s != null) document.getElementById('s').value = weapon.s;
    document.getElementById('ap').value = (weapon.ap != null) ? weapon.ap : 0;
    if (weapon.d != null) document.getElementById('d').value = weapon.d;
}

// ---------- Defender: Faction -> Unit -> Profile ----------

function def_faction_changed() {
    var factionSel = document.getElementById('def_faction');
    var unitSel = document.getElementById('def_unit');
    var profileSel = document.getElementById('def_profile');
    clear_select(unitSel, '-- Elige unidad --');
    clear_select(profileSel, '-- Perfil --');

    var faction = FACTIONS[factionSel.value];
    if (!faction) return;

    faction.units.forEach(function(unit) {
        if (!unit.profiles || unit.profiles.length === 0) return;
        var opt = document.createElement('option');
        opt.value = unit.name;
        opt.textContent = unit.name;
        unitSel.appendChild(opt);
    });
}

function def_unit_changed() {
    var factionSel = document.getElementById('def_faction');
    var unitSel = document.getElementById('def_unit');
    var profileSel = document.getElementById('def_profile');
    clear_select(profileSel, '-- Perfil --');

    var faction = FACTIONS[factionSel.value];
    if (!faction) return;
    var unit = find_unit(faction, unitSel.value);
    if (!unit) return;

    unit.profiles.forEach(function(profile, idx) {
        var opt = document.createElement('option');
        opt.value = idx;
        opt.textContent = profile.name;
        profileSel.appendChild(opt);
    });

    // Si solo hay un perfil, se aplica directamente.
    if (unit.profiles.length === 1) {
        profileSel.value = 0;
        def_profile_changed();
    }
}

function def_profile_changed() {
    var factionSel = document.getElementById('def_faction');
    var unitSel = document.getElementById('def_unit');
    var profileSel = document.getElementById('def_profile');

    var faction = FACTIONS[factionSel.value];
    if (!faction) return;
    var unit = find_unit(faction, unitSel.value);
    if (!unit) return;
    var profile = unit.profiles[profileSel.value];
    if (!profile) return;

    if (profile.t != null) document.getElementById('t').value = profile.t;
    if (profile.save != null) document.getElementById('save').value = profile.save;
    document.getElementById('invulnerable').value = (profile.invuln != null) ? profile.invuln : '';
    if (profile.wounds != null) document.getElementById('wounds').value = profile.wounds;
}

function init_combos() {
    document.getElementById('atk_faction').addEventListener('change', atk_faction_changed);
    document.getElementById('atk_unit').addEventListener('change', atk_unit_changed);
    document.getElementById('atk_weapon').addEventListener('change', atk_weapon_changed);

    document.getElementById('def_faction').addEventListener('change', def_faction_changed);
    document.getElementById('def_unit').addEventListener('change', def_unit_changed);
    document.getElementById('def_profile').addEventListener('change', def_profile_changed);

    ['faction_file_input', 'faction_folder_input'].forEach(function(id) {
        var input = document.getElementById(id);
        if (!input) return;
        input.addEventListener('change', function(evt) {
            if (evt.target.files && evt.target.files.length > 0) {
                load_factions_from_files(evt.target.files);
            }
            // Permite volver a elegir el mismo fichero más tarde.
            evt.target.value = '';
        });
    });

    try_load_cached_factions();
}
