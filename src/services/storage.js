import {
  INITIAL_SEDES,
  INITIAL_OBRAS_SOCIALES,
  INITIAL_PACIENTES,
  INITIAL_TURNOS,
  INITIAL_LIQUIDACIONES,
  INITIAL_FACTURAS,
  INITIAL_CONFIG_PROFESIONAL,
  BLANK_CONFIG_PROFESIONAL,
  BLANK_SEDES,
} from '../data/initialData';

const STORAGE_KEYS = {
  SEDES: 'psicoplus_sedes_v1',
  OBRAS_SOCIALES: 'psicoplus_obras_sociales_v1',
  PACIENTES: 'psicoplus_pacientes_v1',
  TURNOS: 'psicoplus_turnos_v1',
  LIQUIDACIONES: 'psicoplus_liquidaciones_v1',
  FACTURAS: 'psicoplus_facturas_v1',
  CONFIG: 'psicoplus_config_v1',
  THEME: 'psicoplus_theme_v1',
};

// ---------- Datos separados por cuenta ----------
// Cada cuenta (y la demo) guarda sus pacientes, turnos, facturas, configuración, plan y certificado
// de ARCA bajo su propio espacio. Así dos profesionales que usan el mismo navegador, o alguien que
// abre la demo después de cerrar sesión, nunca ven los datos clínicos de otra cuenta.

export const SUBSCRIPTION_KEY = 'psicoplus_subscription_v1';
export const ARCA_CRED_KEY = 'psicoplus_arca_cred_v1';
export const ARCA_TA_KEY = 'psicoplus_arca_ta_v1';

const DATOS_POR_CUENTA = new Set([
  STORAGE_KEYS.SEDES,
  STORAGE_KEYS.OBRAS_SOCIALES,
  STORAGE_KEYS.PACIENTES,
  STORAGE_KEYS.TURNOS,
  STORAGE_KEYS.LIQUIDACIONES,
  STORAGE_KEYS.FACTURAS,
  STORAGE_KEYS.CONFIG,
  SUBSCRIPTION_KEY,
  ARCA_CRED_KEY,
  ARCA_TA_KEY,
]);

const LEGACY_CLAIM_KEY = 'psicoplus_legacy_claimed_v1';
// La cuenta original de la Lic. Toledo: sus datos previos (sin espacio por cuenta) son suyos.
const CUENTA_ORIGINAL_ID = 'user-virna-full';

export const DEMO_NAMESPACE = 'demo';

let espacioActivo = DEMO_NAMESPACE;

/** Espacio de datos de un usuario: 'demo' para la demo, su id para las cuentas reales. */
export const namespaceFor = (user) => (!user || user.isDemo || !user.id ? DEMO_NAMESPACE : String(user.id));

export const getDataNamespace = () => espacioActivo;

/** Clave real en localStorage para un dato de la cuenta activa. */
export const nsKey = (key) => (DATOS_POR_CUENTA.has(key) ? `${key}::${espacioActivo}` : key);

const leerJSON = (key) => {
  try {
    const raw = localStorage.getItem(key);
    return raw == null ? null : JSON.parse(raw);
  } catch {
    return null;
  }
};

/**
 * Antes los datos se guardaban sin separar por cuenta. La primera cuenta real que entra en este
 * navegador se queda con ellos (si no son los datos de ejemplo de la demo). No se borran los
 * originales, por seguridad: solo dejan de leerse.
 */
const reclamarDatosAnteriores = (ns) => {
  try {
    if (ns === DEMO_NAMESPACE) return;
    if (localStorage.getItem(`${STORAGE_KEYS.CONFIG}::${ns}`) !== null) return; // ya tiene datos propios
    if (localStorage.getItem(LEGACY_CLAIM_KEY)) return;
    if (localStorage.getItem(STORAGE_KEYS.PACIENTES) === null && localStorage.getItem(STORAGE_KEYS.CONFIG) === null) return;

    const configVieja = leerJSON(STORAGE_KEYS.CONFIG);
    const esDemo = !configVieja || configVieja.cuit === INITIAL_CONFIG_PROFESIONAL.cuit;
    if (esDemo && ns !== CUENTA_ORIGINAL_ID) return;

    for (const key of DATOS_POR_CUENTA) {
      const valor = localStorage.getItem(key);
      if (valor !== null) localStorage.setItem(`${key}::${ns}`, valor);
    }
    localStorage.setItem(LEGACY_CLAIM_KEY, ns);
  } catch (error) {
    console.error('No se pudieron migrar los datos anteriores:', error);
  }
};

/** Activa el espacio de datos del usuario (llamar antes de leer o guardar sus datos). */
export const setDataNamespace = (user) => {
  espacioActivo = namespaceFor(user);
  reclamarDatosAnteriores(espacioActivo);
  return espacioActivo;
};

// Suma al catálogo guardado (en el navegador o en la cuenta) las obras sociales nuevas del sistema,
// sin tocar los aranceles ya cargados. "Particular" queda siempre al final.
export const completarObrasSociales = (guardadas) => {
  if (!Array.isArray(guardadas) || !guardadas.length) return INITIAL_OBRAS_SOCIALES;
  // Renombra la entrada vieja "Unión Personal / Accord Salud" conservando su arancel.
  const obras = guardadas.map(os => os.id === 'union-personal' && os.sigla === 'ACCORD SALUD' ? { ...os, nombre: 'UNION PERSONAL', sigla: 'UNION PERSONAL' } : os);
  const particular = obras.filter(os => os.id === 'particular');
  return [
    ...obras.filter(os => os.id !== 'particular'),
    ...INITIAL_OBRAS_SOCIALES.filter(os => os.id !== 'particular' && !obras.some(g => g.id === os.id)),
    ...(particular.length ? particular : INITIAL_OBRAS_SOCIALES.filter(os => os.id === 'particular')),
  ];
};

const valoresIniciales = () => {
  const demo = espacioActivo === DEMO_NAMESPACE;
  return {
    sedes: demo ? INITIAL_SEDES : BLANK_SEDES,
    pacientes: demo ? INITIAL_PACIENTES : [],
    turnos: demo ? INITIAL_TURNOS : [],
    liquidaciones: demo ? INITIAL_LIQUIDACIONES : [],
    facturas: demo ? INITIAL_FACTURAS : [],
    config: demo ? INITIAL_CONFIG_PROFESIONAL : BLANK_CONFIG_PROFESIONAL,
  };
};

const comoLista = (v, porDefecto) => (Array.isArray(v) ? v : porDefecto);

export const getStoredData = () => {
  const base = valoresIniciales();
  let theme = 'light';
  try {
    theme = localStorage.getItem(STORAGE_KEYS.THEME) || 'light';
    const sedes = comoLista(leerJSON(nsKey(STORAGE_KEYS.SEDES)), base.sedes);
    const obrasSociales = completarObrasSociales(leerJSON(nsKey(STORAGE_KEYS.OBRAS_SOCIALES)));
    const pacientes = comoLista(leerJSON(nsKey(STORAGE_KEYS.PACIENTES)), base.pacientes);
    const turnos = comoLista(leerJSON(nsKey(STORAGE_KEYS.TURNOS)), base.turnos);
    const liquidaciones = comoLista(leerJSON(nsKey(STORAGE_KEYS.LIQUIDACIONES)), base.liquidaciones);
    const facturas = comoLista(leerJSON(nsKey(STORAGE_KEYS.FACTURAS)), base.facturas);
    const guardada = leerJSON(nsKey(STORAGE_KEYS.CONFIG));
    const config = guardada && typeof guardada === 'object' ? { ...base.config, ...guardada } : base.config;

    return { sedes, obrasSociales, pacientes, turnos, liquidaciones, facturas, config, theme };
  } catch (error) {
    console.error('Error loading data from localStorage:', error);
    return { ...base, obrasSociales: INITIAL_OBRAS_SOCIALES, theme };
  }
};

export const saveToStorage = (key, data) => {
  try {
    localStorage.setItem(nsKey(key), typeof data === 'string' ? data : JSON.stringify(data));
  } catch (error) {
    console.error(`Error saving ${key} to localStorage:`, error);
  }
};

export const exportFullBackup = () => {
  const fullData = getStoredData();
  const blob = new Blob([JSON.stringify(fullData, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const d = new Date();
  const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  link.href = url;
  link.download = `PsicoPlus_Backup_${dateStr}.json`;
  link.click();
  URL.revokeObjectURL(url);
};

/** Restaura una copia de seguridad en la cuenta activa. Devuelve false si el archivo no es válido. */
export const restoreBackup = (parsed) => {
  if (!parsed || !Array.isArray(parsed.pacientes) || !Array.isArray(parsed.turnos)) return false;
  const pares = [
    [STORAGE_KEYS.SEDES, parsed.sedes],
    [STORAGE_KEYS.OBRAS_SOCIALES, parsed.obrasSociales],
    [STORAGE_KEYS.PACIENTES, parsed.pacientes],
    [STORAGE_KEYS.TURNOS, parsed.turnos],
    [STORAGE_KEYS.LIQUIDACIONES, parsed.liquidaciones],
    [STORAGE_KEYS.FACTURAS, parsed.facturas],
    [STORAGE_KEYS.CONFIG, parsed.config],
  ];
  for (const [key, valor] of pares) {
    if (valor !== undefined && valor !== null) saveToStorage(key, valor);
  }
  return true;
};

/** Vuelve la demo a sus datos de ejemplo. Solo actúa sobre el espacio de la demo. */
export const resetToDemoData = () => {
  if (espacioActivo !== DEMO_NAMESPACE) return;
  saveToStorage(STORAGE_KEYS.SEDES, INITIAL_SEDES);
  saveToStorage(STORAGE_KEYS.OBRAS_SOCIALES, INITIAL_OBRAS_SOCIALES);
  saveToStorage(STORAGE_KEYS.PACIENTES, INITIAL_PACIENTES);
  saveToStorage(STORAGE_KEYS.TURNOS, INITIAL_TURNOS);
  saveToStorage(STORAGE_KEYS.LIQUIDACIONES, INITIAL_LIQUIDACIONES);
  saveToStorage(STORAGE_KEYS.FACTURAS, INITIAL_FACTURAS);
  saveToStorage(STORAGE_KEYS.CONFIG, INITIAL_CONFIG_PROFESIONAL);
  window.location.reload();
};
