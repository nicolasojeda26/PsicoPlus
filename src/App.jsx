import React, { useState, useEffect, useRef } from 'react';
import { getStoredData, saveToStorage, completarObrasSociales, setDataNamespace } from './services/storage';
import { getSubscriptionData, saveSubscriptionData, getEffectiveSubscription, loadServerSubscription } from './services/subscription';
import { cargarClinico, guardarClinico, marcarSucio, marcarSincronizado, leerMeta } from './services/clinicalCloud';
import { decidirSync, COLECCIONES_CLINICAS } from './lib/clinicalMerge';
import { getCurrentUser, setCurrentUser, clearCurrentUser, DEMO_USER } from './services/auth';
import { Header } from './components/Header';
import { Sidebar } from './components/Sidebar';
import { DashboardView } from './components/Dashboard/DashboardView';
import { AgendaView } from './components/Agenda/AgendaView';
import { PacientesView } from './components/Pacientes/PacientesView';
import { FacturasView } from './components/Facturas/FacturasView';
import { LiquidacionesView } from './components/Liquidaciones/LiquidacionesView';
import { FinanzasView } from './components/Finanzas/FinanzasView';
import { PortalTurnosView } from './components/PortalPacientes/PortalTurnosView';
import { ConfiguracionView } from './components/Configuracion/ConfiguracionView';
import { MobileBottomNav } from './components/MobileBottomNav';
import { ToastProvider } from './components/Common/Toast';
import { useToast } from './components/Common/useToast';
import { ConfirmProvider } from './components/Common/ConfirmDialog';
import { useConfirm } from './components/Common/useConfirm';
import { CommandPalette } from './components/Common/CommandPalette';
import { UpgradeModal } from './components/Common/UpgradeModal';
import { AuthModal } from './components/Auth/AuthModal';
import { LandingPage } from './components/Landing/LandingPage';
import { LegalModal } from './components/Legal/LegalModal';
import { BrandMark, BrandWordmark } from './components/Common/BrandMark';
import { CookieConsentBanner } from './components/Common/CookieConsentBanner';
import { ErrorBoundary } from './components/Common/ErrorBoundary';
import { isSupabaseConfigured } from './lib/supabase';
import { sanitizarSolicitud } from './lib/agendaPortal';
import { getPortalId, armarDatosPortal, publicarPortal, cargarPortal, enviarSolicitud, recibirSolicitudes, borrarSolicitudes, resetPortalCache } from './services/portalCloud';
import { hasCloudSession, loadCloudSettingsResult, saveCloudSettings, closeCloudSession } from './services/cloudSettings';
import './App.css';

// Datos de un usuario: activa su espacio en el navegador y completa el perfil si está vacío.
const datosDeCuenta = (user) => {
  setDataNamespace(user);
  const data = getStoredData();
  if (user && !user.isDemo && !data.config.nombre) {
    data.config = { ...data.config, nombre: user.nombre || '', email: data.config.email || user.email || '' };
  }
  return data;
};

export function AppContent() {
  // Detect URL parameters first so ?demo=true nunca carga datos de otra cuenta.
  const urlParams = new URLSearchParams(window.location.search);
  const isDirectPortal = urlParams.get('portal') === 'paciente' || urlParams.get('portal') === 'turnos' || urlParams.get('reserva') === 'true';
  const isDirectLanding = urlParams.get('landing') === 'true';
  const isDirectDemo = urlParams.get('demo') === 'true';
  const isDirectApp = urlParams.get('app') === 'true' || isDirectDemo;
  // Link del portal con la cuenta del profesional: ?portal=paciente&p=<id>
  const portalParamId = isDirectPortal ? urlParams.get('p') : null;

  // Se lee una sola vez al montar (antes se re-leía todo localStorage en cada render).
  const [initialUser] = useState(() => (isDirectDemo ? DEMO_USER : getCurrentUser()));
  const [initial] = useState(() => datosDeCuenta(initialUser));
  const toast = useToast();
  const confirmDialog = useConfirm();

  // Visitantes nuevos (sin sesión guardada) ven primero la landing pública.
  let hasStoredSession = false;
  try {
    hasStoredSession = !!localStorage.getItem('psicoplus_current_user_v1');
  } catch {
    hasStoredSession = false;
  }

  // Navigation & View Mode
  const [viewMode, setViewMode] = useState(
    isDirectPortal
      ? 'portal-standalone'
      : isDirectLanding
      ? 'landing'
      : isDirectApp || hasStoredSession
      ? 'app'
      : 'landing'
  );
  const [isPortalDemoPreview, setIsPortalDemoPreview] = useState(false);
  const [configSyncVersion, setConfigSyncVersion] = useState(0);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [selectedSedeId, setSelectedSedeId] = useState('all');
  const [privacyMode, setPrivacyMode] = useState(false);
  const [isDarkMode, setIsDarkMode] = useState(initial.theme === 'dark');
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);

  // User & Subscription state
  const [currentUser, setCurUser] = useState(initialUser);
  const [storedSubscription, setSubscription] = useState(getSubscriptionData);
  const subscription = getEffectiveSubscription(currentUser, storedSubscription);

  // Modals state
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState(false);
  const [upgradeReason, setUpgradeReason] = useState('');
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState('register');
  const [isLegalModalOpen, setIsLegalModalOpen] = useState(false);
  const [legalModalTab, setLegalModalTab] = useState('terminos');

  const handleOpenLegal = (tab = 'terminos') => {
    setLegalModalTab(tab);
    setIsLegalModalOpen(true);
  };

  // Business Data state
  const [sedes, setSedes] = useState(initial.sedes);
  const [obrasSociales, setObrasSociales] = useState(initial.obrasSociales);
  const [pacientes, setPacientes] = useState(initial.pacientes);
  const [turnos, setTurnos] = useState(initial.turnos);
  const [liquidaciones, setLiquidaciones] = useState(initial.liquidaciones);
  const [facturas, setFacturas] = useState(initial.facturas || []);
  const [config, setConfig] = useState(initial.config);

  // Detail / Form Modals state
  const [selectedPaciente, setSelectedPaciente] = useState(null);
  const [isTurnoModalOpen, setIsTurnoModalOpen] = useState(false);
  const [isPacienteModalOpen, setIsPacienteModalOpen] = useState(false);
  const [facturaPreselectedPaciente, setFacturaPreselectedPaciente] = useState(null);

  // Configuración de la cuenta en la nube: 'local' | 'syncing' | 'synced' | 'error' | 'confirm-email'
  const [cloudStatus, setCloudStatus] = useState('local');
  // Id público del portal de pacientes del profesional (su cuenta en la nube).
  const [portalId, setPortalId] = useState(null);
  // Portal abierto por un paciente desde el link: datos del profesional traídos de la nube.
  const [remotePortal, setRemotePortal] = useState({ status: portalParamId ? 'loading' : 'off', data: null });

  // ---------- Historias clínicas en la nube ----------
  // Copia de cada colección que vino de la nube o del cambio de cuenta (no hay que volver a subirla).
  const clinicoAplicado = useRef({ pacientes: initial.pacientes, turnos: initial.turnos, facturas: initial.facturas || [], liquidaciones: initial.liquidaciones });
  const clinicoActual = useRef({});
  clinicoActual.current = { pacientes, turnos, facturas, liquidaciones };
  const clinicoListo = useRef(false); // true cuando la primera sincronización de la sesión terminó bien
  const clinicoTimers = useRef({});
  const SETTERS_CLINICOS = { pacientes: setPacientes, turnos: setTurnos, facturas: setFacturas, liquidaciones: setLiquidaciones };
  const KEYS_CLINICAS = { pacientes: 'psicoplus_pacientes_v1', turnos: 'psicoplus_turnos_v1', facturas: 'psicoplus_facturas_v1', liquidaciones: 'psicoplus_liquidaciones_v1' };

  const aplicarClinico = (coleccion, datos) => {
    clinicoAplicado.current = { ...clinicoAplicado.current, [coleccion]: datos };
    clinicoActual.current = { ...clinicoActual.current, [coleccion]: datos };
    SETTERS_CLINICOS[coleccion](datos);
    saveToStorage(KEYS_CLINICAS[coleccion], datos);
  };

  // Compara lo del navegador con lo de la nube y deja las dos copias iguales.
  const syncClinico = async () => {
    const res = await cargarClinico();
    if (!res.ok) {
      clinicoListo.current = false;
      // Sin la tabla (migración pendiente) se sigue como antes: solo en el navegador, sin marcar error.
      if (res.reason === 'no-table') return true;
      if (res.reason !== 'no-session') console.error('No se pudieron traer las historias clínicas de la cuenta:', res.error);
      return false;
    }
    const meta = leerMeta();
    let ok = true;
    for (const col of COLECCIONES_CLINICAS) {
      const remota = res.data[col];
      const d = decidirSync({ local: clinicoActual.current[col], remota: remota ? remota.data : null, remotaUpdatedAt: remota?.updatedAt, meta: meta[col] || {} });
      if (d.accion === 'bajar' || d.accion === 'unir') aplicarClinico(col, d.datos);
      if ((d.accion === 'bajar' || d.accion === 'nada') && remota) marcarSincronizado(col, remota.updatedAt);
      if (d.accion === 'subir' || d.accion === 'unir') {
        const subida = await guardarClinico(col, d.datos);
        if (!subida.ok) ok = false;
      }
    }
    clinicoListo.current = ok;
    return ok;
  };

  // Plan: con sesión en la nube, manda lo que dice el servidor (tabla subscriptions).
  const syncPlan = async () => {
    const res = await loadServerSubscription();
    if (!res.ok) return null;
    setSubscription(res.subscription);
    saveSubscriptionData(res.subscription);
    return res.subscription;
  };

  // Cambia de cuenta (login, demo o cierre de sesión): carga solo los datos de esa cuenta.
  const cargarCuenta = (user) => {
    resetPortalCache();
    const data = datosDeCuenta(user);
    setSedes(data.sedes);
    setObrasSociales(data.obrasSociales);
    setPacientes(data.pacientes);
    setTurnos(data.turnos);
    setLiquidaciones(data.liquidaciones);
    setFacturas(data.facturas || []);
    setConfig(data.config);
    setSubscription(getSubscriptionData());
    clinicoAplicado.current = { pacientes: data.pacientes, turnos: data.turnos, facturas: data.facturas || [], liquidaciones: data.liquidaciones };
    clinicoActual.current = { ...clinicoAplicado.current }; // la sincronización tiene que ver ya esta cuenta, no la anterior
    clinicoListo.current = false;
    setSelectedPaciente(null);
    setFacturaPreselectedPaciente(null);
    setSelectedSedeId('all');
    setPortalId(null);
    setConfigSyncVersion((v) => v + 1);
    return { ...data, subscription: getSubscriptionData() };
  };

  const applyCloudSettings = (data) => {
    if (data.config) { setConfig(data.config); saveToStorage('psicoplus_config_v1', data.config); }
    if (data.sedes) { setSedes(data.sedes); saveToStorage('psicoplus_sedes_v1', data.sedes); }
    if (data.obrasSociales) {
      const obras = completarObrasSociales(data.obrasSociales);
      setObrasSociales(obras);
      saveToStorage('psicoplus_obras_sociales_v1', obras);
    }
    setConfigSyncVersion((v) => v + 1);
  };

  // Trae la configuración guardada en la cuenta; si la cuenta todavía no tiene, sube la de este navegador.
  const syncFromCloud = async (user, local) => {
    try {
      if (!user || user.isDemo) { setCloudStatus('local'); return; }
      if (!(await hasCloudSession(user.email))) { setCloudStatus('local'); return; }
      setCloudStatus('syncing');
      const remotaRes = await loadCloudSettingsResult();
      if (!remotaRes.ok) {
        setCloudStatus('error');
        return;
      }
      const remota = remotaRes.data;
      if (remota && (remota.config || remota.sedes || remota.obrasSociales)) {
        applyCloudSettings(remota);
      } else {
        const res = await saveCloudSettings(local);
        if (!res.ok) { setCloudStatus('error'); return; }
      }
      await syncPlan();
      const clinicoOk = await syncClinico();
      setCloudStatus(clinicoOk ? 'synced' : 'error');
      setPortalId(await getPortalId());
    } catch (err) {
      console.error('Error sincronizando cuenta:', err);
      setCloudStatus('error');
    }
  };

  const pushToCloud = async (parcial) => {
    if (currentUser?.isDemo || cloudStatus === 'local' || cloudStatus === 'confirm-email') return;
    setCloudStatus('syncing');
    const res = await saveCloudSettings(parcial);
    setCloudStatus(res.ok ? 'synced' : 'error');
    if (!res.ok) toast.showError('No se pudo guardar en tu cuenta. Quedó guardado en este navegador; reintentá con conexión.');
  };

  // Al abrir la app con una sesión ya iniciada, se trae la última configuración de la cuenta.
  useEffect(() => {
    if (portalParamId) return; // el paciente no tiene sesión: el portal se carga aparte
    syncFromCloud(currentUser, { config, sedes, obrasSociales, subscription: storedSubscription }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Paciente que abre el link: trae sedes, horarios y horarios ocupados del profesional.
  useEffect(() => {
    if (!portalParamId) return;
    cargarPortal(portalParamId)
      .then(data => setRemotePortal({ status: data ? 'ok' : 'missing', data }))
      .catch(() => setRemotePortal({ status: 'error', data: null }));
  }, [portalParamId]);

  // El profesional publica su portal (sin datos de pacientes) cada vez que cambian sedes, horarios o turnos.
  useEffect(() => {
    if (cloudStatus !== 'synced' || !portalId || currentUser?.isDemo) return;
    const timer = setTimeout(() => {
      publicarPortal(armarDatosPortal({ config, sedes, obrasSociales, turnos })).catch(() => {});
    }, 1500);
    return () => clearTimeout(timer);
  }, [cloudStatus, portalId, currentUser, config, sedes, obrasSociales, turnos]);

  // Solicitudes de turno que los pacientes enviaron desde el link: se suman a la agenda.
  useEffect(() => {
    if (cloudStatus !== 'synced' || !portalId || currentUser?.isDemo) return;
    let cancelado = false;
    const revisar = async () => {
      try {
        const filas = await recibirSolicitudes();
        if (cancelado || !filas.length) return;
        setTurnos(prev => {
          const nuevos = filas.map(f => sanitizarSolicitud(f.turno, f.id)).filter(t => t && !prev.some(p => p.id === t.id));
          if (!nuevos.length) return prev;
          const updated = [...nuevos, ...prev];
          saveToStorage('psicoplus_turnos_v1', updated);
          return updated;
        });
        await borrarSolicitudes(filas.map(f => f.id));
        toast.showInfo(filas.length === 1
          ? `Nueva solicitud de turno de ${filas[0].turno?.pacienteNombre || 'un paciente'} desde el portal.`
          : `${filas.length} nuevas solicitudes de turno desde el portal.`);
      } catch (err) {
        console.error('No se pudieron revisar las solicitudes del portal:', err);
      }
    };
    revisar();
    const intervalo = setInterval(revisar, 60000);
    const alVolver = () => { if (document.visibilityState === 'visible') revisar(); };
    document.addEventListener('visibilitychange', alVolver);
    return () => { cancelado = true; clearInterval(intervalo); document.removeEventListener('visibilitychange', alVolver); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cloudStatus, portalId, currentUser]);

  // Cada cambio en pacientes, turnos, facturas o liquidaciones se sube a la cuenta (con un pequeño
  // retraso para agrupar ediciones seguidas). Sin conexión queda pendiente y se sube al volver.
  useEffect(() => {
    if (!currentUser || currentUser.isDemo) return;
    for (const col of COLECCIONES_CLINICAS) {
      const lista = clinicoActual.current[col];
      if (lista === clinicoAplicado.current[col]) continue;
      clinicoAplicado.current = { ...clinicoAplicado.current, [col]: lista };
      marcarSucio(col);
      if (cloudStatus !== 'synced' || !clinicoListo.current) continue;
      clearTimeout(clinicoTimers.current[col]);
      clinicoTimers.current[col] = setTimeout(async () => {
        const res = await guardarClinico(col, clinicoActual.current[col]);
        if (!res.ok) {
          setCloudStatus('error');
          toast.showError('No se pudo guardar en tu cuenta. Quedó en este navegador y se va a subir cuando vuelva la conexión.');
        }
      }, 1200);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pacientes, turnos, facturas, liquidaciones]);

  // Al volver a la pestaña o recuperar conexión: trae lo cargado desde otro dispositivo y sube lo pendiente.
  useEffect(() => {
    if (!currentUser || currentUser.isDemo || !['synced', 'error'].includes(cloudStatus)) return;
    let enCurso = false;
    const resincronizar = async () => {
      if (enCurso || document.visibilityState !== 'visible') return;
      enCurso = true;
      try {
        await syncPlan();
        const ok = await syncClinico();
        setCloudStatus(ok ? 'synced' : 'error');
      } finally {
        enCurso = false;
      }
    };
    document.addEventListener('visibilitychange', resincronizar);
    window.addEventListener('online', resincronizar);
    return () => {
      document.removeEventListener('visibilitychange', resincronizar);
      window.removeEventListener('online', resincronizar);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cloudStatus, currentUser]);

  // Vuelta de Mercado Pago (?pago=ok|pendiente|error): el webhook puede tardar unos segundos en activar PRO.
  const pagoParam = useRef(new URLSearchParams(window.location.search).get('pago'));
  useEffect(() => {
    const pago = pagoParam.current;
    if (!pago) return;
    pagoParam.current = null;
    const url = new URL(window.location.href);
    url.searchParams.delete('pago');
    ['collection_id', 'collection_status', 'payment_id', 'status', 'external_reference', 'payment_type', 'merchant_order_id', 'preference_id', 'site_id', 'processing_mode', 'merchant_account_id'].forEach(k => url.searchParams.delete(k));
    window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    if (pago === 'error') { toast.showError('El pago no se completó. Podés intentarlo de nuevo cuando quieras.'); return; }
    if (pago === 'pendiente') { toast.showInfo('Tu pago quedó pendiente. Apenas Mercado Pago lo acredite, se activa PRO automáticamente.'); return; }
    toast.showInfo('¡Gracias! Estamos confirmando tu pago con Mercado Pago…');
    let intentos = 0;
    const revisar = async () => {
      intentos += 1;
      const sub = await syncPlan();
      if (sub?.plan === 'pro') { toast.showSuccess('¡Listo! Tu plan PRO ya está activo.'); return; }
      if (intentos < 10) setTimeout(revisar, 3000);
      else toast.showInfo('El pago se está procesando. Si en unos minutos no ves PRO activo, escribinos por WhatsApp.');
    };
    setTimeout(revisar, 1500);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync dark mode class with HTML element
  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
      saveToStorage('psicoplus_theme_v1', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      saveToStorage('psicoplus_theme_v1', 'light');
    }
  }, [isDarkMode]);

  // Global Keyboard Shortcuts (Ctrl+K)
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsSearchOpen(prev => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Cuentas que solo existían en el navegador: se conectan a la nube volviendo a ingresar la contraseña.
  const handleConnectAccount = () => {
    setAuthModalMode('login');
    setIsAuthModalOpen(true);
  };
  const needsCloudConnection =
    isSupabaseConfigured && !currentUser?.isDemo && (cloudStatus === 'local' || cloudStatus === 'confirm-email');

  const handleOpenUpgrade = (reason = '') => {
    setUpgradeReason(reason);
    setIsUpgradeModalOpen(true);
  };

  const handlePlanUpdated = (newSub) => {
    setSubscription(newSub);
    saveSubscriptionData(newSub);
  };

  const handleAuthSuccess = (user, isNewRegistration = false, cloud = null) => {
    if (user?.isDemo && !currentUser?.isDemo) {
      closeCloudSession().catch(() => {});
      setCloudStatus('local');
    }
    setCurUser(user);
    setCurrentUser(user);
    const datos = cargarCuenta(user);
    let localConfig = datos.config;
    let localSedes = datos.sedes;

    if (isNewRegistration) {
      // Configure initial profile for the new psychologist
      const newConfig = {
        ...localConfig,
        nombre: user.nombre,
        matriculaProvincial: user.matriculaProvincial || 'M.P. En trámite',
        colegio: user.colegio || 'Colegio de Psicólogos',
        telefono: user.telefono || localConfig.telefono,
        email: user.email,
      };
      setConfig(newConfig);
      saveToStorage('psicoplus_config_v1', newConfig);
      localConfig = newConfig;

      // Sede inicial del usuario
      if (user.consultorioInicial?.nombre) {
        const newSedes = [
          {
            id: `sede-${Date.now()}`,
            nombre: user.consultorioInicial.nombre,
            direccion: user.consultorioInicial.direccion,
            diasAtencion: 'Lunes a Viernes',
            color: '#0d9488',
            badgeClass: 'badge-sede-centro',
            icono: 'Building2',
          }
        ];
        setSedes(newSedes);
        saveToStorage('psicoplus_sedes_v1', newSedes);
        localSedes = newSedes;
      }
    }

    if (cloud?.reason === 'confirm-email') {
      setCloudStatus('confirm-email');
      toast.showInfo('Te enviamos un correo para confirmar tu cuenta. Hasta entonces, la configuración queda solo en este navegador.');
    } else {
      syncFromCloud(user, { config: localConfig, sedes: localSedes, obrasSociales: datos.obrasSociales, subscription: datos.subscription });
    }

    setViewMode('app');
    setActiveTab('dashboard');
  };

  const handleLogout = async () => {
    const ok = await confirmDialog.confirm({
      title: 'Cerrar sesión',
      message: '¿Querés cerrar la sesión actual y volver a la página principal?',
      confirmText: 'Cerrar sesión',
      cancelText: 'Seguir acá',
    });
    if (ok) {
      clearCurrentUser();
      setCurUser(DEMO_USER);
      cargarCuenta(DEMO_USER);
      closeCloudSession().catch(() => {});
      setCloudStatus('local');
      setViewMode('landing');
    }
  };

  // Persist state updates to localStorage
  const handleSaveObrasSociales = (nuevas) => {
    setObrasSociales(nuevas);
    saveToStorage('psicoplus_obras_sociales_v1', nuevas);
    pushToCloud({ obrasSociales: nuevas });
  };

  const handleSaveSedes = (newSedes) => {
    setSedes(newSedes);
    saveToStorage('psicoplus_sedes_v1', newSedes);
    pushToCloud({ sedes: newSedes });
  };

  const handleSaveConfig = (newConfig) => {
    setConfig(newConfig);
    saveToStorage('psicoplus_config_v1', newConfig);
    pushToCloud({ config: newConfig });
  };

  const handleSavePaciente = (pacienteData) => {
    let updated;
    const exists = pacientes.some(p => p.id === pacienteData.id);
    if (exists) {
      updated = pacientes.map(p => p.id === pacienteData.id ? pacienteData : p);
    } else {
      updated = [pacienteData, ...pacientes];
    }
    setPacientes(updated);
    saveToStorage('psicoplus_pacientes_v1', updated);
    if (selectedPaciente?.id === pacienteData.id) {
      setSelectedPaciente(pacienteData);
    }
  };

  const handleDeletePaciente = (pacienteId) => {
    const updated = pacientes.filter(p => p.id !== pacienteId);
    setPacientes(updated);
    saveToStorage('psicoplus_pacientes_v1', updated);
    if (selectedPaciente?.id === pacienteId) setSelectedPaciente(null);
  };

  const handleSaveTurno = (turnoData) => {
    let updated;
    const exists = turnos.some(t => t.id === turnoData.id);
    if (exists) {
      updated = turnos.map(t => t.id === turnoData.id ? turnoData : t);
    } else {
      updated = [turnoData, ...turnos];
    }
    setTurnos(updated);
    saveToStorage('psicoplus_turnos_v1', updated);
  };

  const handleDeleteTurno = (turnoId) => {
    const updated = turnos.filter(t => t.id !== turnoId);
    setTurnos(updated);
    saveToStorage('psicoplus_turnos_v1', updated);
  };

  // Al aceptar una solicitud del portal, el turno se vincula a la ficha del paciente
  // (la existente si coincide el DNI, o una nueva con los datos que cargó en el link).
  const fichaParaSolicitud = (turno, lista) => {
    const dni = String(turno.pacienteDni || '').replace(/\D/g, '');
    const existente = dni && lista.find(p => String(p.dni || '').replace(/\D/g, '') === dni);
    if (existente) return { paciente: existente, nueva: false };
    const os = obrasSociales.find(o => o.nombre === turno.pacienteObraSocial || o.sigla === turno.pacienteObraSocial);
    return {
      nueva: true,
      paciente: {
        id: `pac-${Date.now()}`,
        nombreCompleto: turno.pacienteNombre || 'Paciente',
        dni: turno.pacienteDni || '',
        telefono: turno.pacienteTelefono || '',
        email: turno.pacienteEmail || '',
        sedeHabitualId: turno.sedeId || sedes[0]?.id || '',
        obraSocialId: os?.id || 'particular',
        numeroAfiliado: turno.numeroAfiliado || '',
        sesionesAutorizadas: 10,
        sesionesConsumidas: 0,
        coseguroPactado: Number(turno.coseguroMonto) || 0,
        estadoTratamiento: 'Activo',
        fechaInicio: turno.fecha,
        motivoConsulta: turno.notas || '',
        evoluciones: [],
      },
    };
  };

  const handleActualizarTurnoEstado = (turnoId, nuevoEstado) => {
    const turno = turnos.find(t => t.id === turnoId);
    let pacienteId = turno?.pacienteId;
    if (turno && String(turno.pacienteId || '').startsWith('pac-web-') && !['Cancelado', 'Solicitado (Web)'].includes(nuevoEstado)) {
      const { paciente, nueva } = fichaParaSolicitud(turno, pacientes);
      pacienteId = paciente.id;
      if (nueva) {
        const lista = [paciente, ...pacientes];
        setPacientes(lista);
        saveToStorage('psicoplus_pacientes_v1', lista);
        toast.showInfo(`Se creó la ficha de ${paciente.nombreCompleto} con los datos de su solicitud.`);
      }
    }
    const updated = turnos.map(t => {
      if (t.id === turnoId) {
        return {
          ...t,
          pacienteId,
          estado: nuevoEstado,
          coseguroEstado: nuevoEstado === 'Atendido' ? 'Cobrado' : t.coseguroEstado
        };
      }
      return t;
    });
    setTurnos(updated);
    saveToStorage('psicoplus_turnos_v1', updated);
  };

  const handleSaveEvolucion = (pacienteId, nuevaEvolucion) => {
    const updated = pacientes.map(p => {
      if (p.id === pacienteId) {
        const evos = [nuevaEvolucion, ...(p.evoluciones || [])];
        const nuevasConsumidas = (p.sesionesConsumidas || 0) + 1;
        return {
          ...p,
          evoluciones: evos,
          sesionesConsumidas: nuevasConsumidas,
        };
      }
      return p;
    });

    setPacientes(updated);
    saveToStorage('psicoplus_pacientes_v1', updated);
    
    const currentPac = updated.find(p => p.id === pacienteId);
    if (currentPac) setSelectedPaciente(currentPac);
  };

  // Facturas handlers
  const handleSaveFactura = (facturaData) => {
    // Actualización funcional: al anular se guardan dos comprobantes seguidos sin pisarse.
    setFacturas(prev => {
      const exists = prev.some(f => f.id === facturaData.id);
      const updated = exists ? prev.map(f => f.id === facturaData.id ? facturaData : f) : [facturaData, ...prev];
      saveToStorage('psicoplus_facturas_v1', updated);
      return updated;
    });
  };

  const handleDeleteFactura = (facturaId) => {
    const updated = facturas.filter(f => f.id !== facturaId);
    setFacturas(updated);
    saveToStorage('psicoplus_facturas_v1', updated);
  };

  const handleUpdateFacturaEstado = (facturaId, nuevoEstado) => {
    const updated = facturas.map(f => f.id === facturaId ? { ...f, estado: nuevoEstado } : f);
    setFacturas(updated);
    saveToStorage('psicoplus_facturas_v1', updated);
  };

  const handleSaveLiquidacion = (nuevaLiq) => {
    // Actualización funcional: la liquidación masiva guarda varias seguidas sin pisarse.
    setLiquidaciones(prev => {
      const updated = [nuevaLiq, ...prev];
      saveToStorage('psicoplus_liquidaciones_v1', updated);
      return updated;
    });
  };

  const handleUpdateLiquidacionEstado = (liqId, nuevoEstado) => {
    const updated = liquidaciones.map(l => l.id === liqId ? { ...l, estado: nuevoEstado } : l);
    setLiquidaciones(updated);
    saveToStorage('psicoplus_liquidaciones_v1', updated);
  };

  const handleDeleteLiquidacion = (liqId) => {
    const updated = liquidaciones.filter(l => l.id !== liqId);
    setLiquidaciones(updated);
    saveToStorage('psicoplus_liquidaciones_v1', updated);
  };

  // Counters
  const pacientesEnAlertaCount = pacientes.filter(p => {
    if (p.obraSocialId === 'particular') return false;
    const restantes = (p.sesionesAutorizadas || 10) - (p.sesionesConsumidas || 0);
    return restantes <= 2;
  }).length;

  const turnosWebPendientesCount = turnos.filter(t => t.estado === 'Solicitado (Web)').length;

  // Render 1: Standalone Patient Portal Mode
  if (viewMode === 'portal-standalone') {
    return (
      <div className="min-h-screen bg-transparent text-[var(--text-main)] p-3 sm:p-6 md:p-8 flex flex-col justify-between">
        <div className="w-full max-w-3xl mx-auto flex items-center justify-between mb-4">
          <span className="flex items-center gap-2"><BrandMark size={28} /><BrandWordmark className="text-[var(--text-main)]" /><span className="text-[12.5px] text-slate-500 ml-1 hidden sm:inline">Portal de pacientes</span></span>
          <button
            onClick={() => {
              if (isPortalDemoPreview) {
                setIsPortalDemoPreview(false);
                setViewMode('landing');
                return;
              }
              // Recarga completa: así la app del profesional sincroniza su cuenta al entrar.
              window.location.href = window.location.pathname;
            }}
            className="h-9 px-3 rounded-lg text-[13px] text-slate-600 hover:text-slate-900 hover:bg-slate-900/5 font-medium"
          >
            {isPortalDemoPreview ? '← Volver al inicio' : 'Acceso profesional →'}
          </button>
        </div>
        {!portalParamId && !hasStoredSession && !isPortalDemoPreview ? (
          <div className="max-w-md mx-auto card p-6 text-center text-[14px] text-slate-600 dark:text-slate-300">
            Este link de turnos es de una versión anterior. Pedile a tu profesional que te envíe el link nuevo.
          </div>
        ) : portalParamId ? (
          remotePortal.status === 'ok' ? (
            <PortalTurnosView
              sedes={remotePortal.data.sedes || []}
              obrasSociales={remotePortal.data.obrasSociales || []}
              turnos={remotePortal.data.ocupados || []}
              config={remotePortal.data.config || {}}
              onSaveTurno={(turno) => enviarSolicitud(portalParamId, turno)}
              isStandalone={true}
            />
          ) : (
            <div className="max-w-md mx-auto card p-6 text-center text-[14px] text-slate-600 dark:text-slate-300">
              {remotePortal.status === 'loading' && 'Cargando los horarios disponibles…'}
              {remotePortal.status === 'missing' && 'Este link de turnos todavía no está activo. Pedile a tu profesional un link nuevo.'}
              {remotePortal.status === 'error' && 'No pudimos cargar los horarios. Revisá tu conexión y volvé a abrir el link.'}
            </div>
          )
        ) : (
          <PortalTurnosView
            sedes={sedes}
            obrasSociales={obrasSociales}
            turnos={turnos}
            config={config}
            onSaveTurno={handleSaveTurno}
            isStandalone={true}
          />
        )}
        <footer className="text-center text-[12px] text-slate-400 mt-8 pb-6">
          © {new Date().getFullYear()} PsicoPlus - Sistema de Gestión Profesional
        </footer>
      </div>
    );
  }

  // Render 2: Landing Page View
  if (viewMode === 'landing') {
    return (
      <>
        <LandingPage
          onStartFree={() => {
            setAuthModalMode('register');
            setIsAuthModalOpen(true);
          }}
          onLogin={() => {
            setAuthModalMode('login');
            setIsAuthModalOpen(true);
          }}
          onOpenDemo={() => {
            if (!currentUser?.isDemo) {
              // La demo nunca muestra los datos de una cuenta real: cierra la sesión anterior.
              closeCloudSession();
              setCloudStatus('local');
            }
            setCurrentUser(DEMO_USER);
            setCurUser(DEMO_USER);
            cargarCuenta(DEMO_USER);
            setViewMode('app');
            setActiveTab('dashboard');
          }}
          onGoToPortal={() => {
            if (!currentUser?.isDemo) {
              closeCloudSession().catch(() => {});
              setCloudStatus('local');
            }
            setCurUser(DEMO_USER);
            cargarCuenta(DEMO_USER);
            setIsPortalDemoPreview(true);
            setViewMode('portal-standalone');
          }}
          onOpenLegal={handleOpenLegal}
        />

        <AuthModal
          isOpen={isAuthModalOpen}
          onClose={() => setIsAuthModalOpen(false)}
          key={`${authModalMode}-${isAuthModalOpen}`}
          initialMode={authModalMode}
          onAuthSuccess={handleAuthSuccess}
        />

        <LegalModal
          isOpen={isLegalModalOpen}
          onClose={() => setIsLegalModalOpen(false)}
          initialTab={legalModalTab}
        />

        <CookieConsentBanner onOpenLegal={handleOpenLegal} />
      </>
    );
  }

  // Render 3: Main Professional App View
  return (
    <div className="min-h-screen flex bg-transparent text-[var(--text-main)] transition-colors">
      
      {/* Sidebar Navigation */}
      <Sidebar 
        activeTab={activeTab} 
        onTabChange={(tab) => {
          setActiveTab(tab);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        config={config}
        subscription={subscription}
        pacientesCount={pacientes.length}
        turnosWebPendientesCount={turnosWebPendientesCount}
        isMobileOpen={isMobileMenuOpen}
        onCloseMobile={() => setIsMobileMenuOpen(false)}
        onOpenUpgradeModal={() => handleOpenUpgrade()}
        onOpenLanding={() => setViewMode('landing')}
        onLogout={handleLogout}
        onOpenLegal={handleOpenLegal}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        
        <Header 
          activeTab={activeTab}
          onNavigateTab={setActiveTab}
          sedes={sedes}
          selectedSedeId={selectedSedeId}
          onSelectSede={setSelectedSedeId}
          privacyMode={privacyMode}
          onTogglePrivacyMode={() => setPrivacyMode(!privacyMode)}
          isDarkMode={isDarkMode}
          onToggleDarkMode={() => setIsDarkMode(!isDarkMode)}
          pacientesEnAlertaCount={pacientesEnAlertaCount}
          onNavigateAlerts={() => setActiveTab('pacientes')}
          turnosWebPendientesCount={turnosWebPendientesCount}
          onNavigatePortal={() => setActiveTab('portal-pacientes')}
          onNavigateAgenda={() => setActiveTab('agenda')}
          onOpenMobileMenu={() => setIsMobileMenuOpen(true)}
          onOpenSearch={() => setIsSearchOpen(true)}
          subscription={subscription}
          onOpenUpgradeModal={() => handleOpenUpgrade()}
          onSignOut={handleLogout}
        />

        <main className="flex-1 p-3.5 sm:p-6 md:p-8 pb-28 md:pb-8 max-w-7xl w-full mx-auto">
          {needsCloudConnection && (
            <div className="mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-900 text-[13.5px]">
              <span>
                {cloudStatus === 'confirm-email'
                  ? 'Confirmá tu cuenta desde el correo que te enviamos y después volvé a conectarla para guardar tus datos en la nube y activar el link de turnos.'
                  : 'Tus datos están guardados solo en este navegador. Conectá tu cuenta (una sola vez) para guardar pacientes, turnos y configuración en la nube y que el link de turnos muestre tus sedes y horarios.'}
              </span>
              <button type="button" onClick={handleConnectAccount} className="btn btn-primary text-xs shrink-0">
                Conectar mi cuenta
              </button>
            </div>
          )}
          <ErrorBoundary key={activeTab} onReset={() => setActiveTab('dashboard')}>
          {activeTab === 'dashboard' && (
            <DashboardView 
              sedes={sedes}
              obrasSociales={obrasSociales}
              pacientes={pacientes}
              turnos={turnos}
              liquidaciones={liquidaciones}
              config={config}
              selectedSedeId={selectedSedeId}
              privacyMode={privacyMode}
              onNavigateTab={setActiveTab}
              onOpenNuevoTurno={() => {
                setActiveTab('agenda');
                setIsTurnoModalOpen(true);
              }}
              onOpenPacienteDetalle={(pac) => {
                setSelectedPaciente(pac);
                setActiveTab('pacientes');
              }}
              onActualizarTurnoEstado={handleActualizarTurnoEstado}
            />
          )}

          {activeTab === 'agenda' && (
            <AgendaView 
              sedes={sedes}
              obrasSociales={obrasSociales}
              pacientes={pacientes}
              turnos={turnos}
              config={config}
              selectedSedeId={selectedSedeId}
              privacyMode={privacyMode}
              onSaveTurno={handleSaveTurno}
              onDeleteTurno={handleDeleteTurno}
              onActualizarTurnoEstado={handleActualizarTurnoEstado}
              onOpenPacienteDetalle={(pac) => {
                setSelectedPaciente(pac);
                setActiveTab('pacientes');
              }}
              isModalOpen={isTurnoModalOpen}
              onCloseModal={() => setIsTurnoModalOpen(false)}
              onOpenNuevoTurno={() => setIsTurnoModalOpen(true)}
              portalId={portalId}
              onOpenPortal={() => setActiveTab('portal-pacientes')}
            />
          )}

          {activeTab === 'pacientes' && (
            <PacientesView 
              sedes={sedes}
              obrasSociales={obrasSociales}
              pacientes={pacientes}
              turnos={turnos}
              config={config}
              privacyMode={privacyMode}
              selectedPaciente={selectedPaciente}
              onSelectPaciente={setSelectedPaciente}
              onSavePaciente={handleSavePaciente}
              onDeletePaciente={handleDeletePaciente}
              onSaveEvolucion={handleSaveEvolucion}
              isCreateModalOpen={isPacienteModalOpen}
              onOpenCreateModal={() => setIsPacienteModalOpen(true)}
              onCloseCreateModal={() => setIsPacienteModalOpen(false)}
              onNavigateFacturar={(pac) => {
                setFacturaPreselectedPaciente(pac);
                setActiveTab('facturas');
              }}
              subscription={subscription}
              onOpenUpgradeModal={handleOpenUpgrade}
            />
          )}

          {activeTab === 'facturas' && (
            <FacturasView 
              facturas={facturas}
              pacientes={pacientes}
              config={config}
              onSaveFactura={handleSaveFactura}
              onDeleteFactura={handleDeleteFactura}
              onUpdateFacturaEstado={handleUpdateFacturaEstado}
              preselectedPaciente={facturaPreselectedPaciente}
              onClearPreselectedPaciente={() => setFacturaPreselectedPaciente(null)}
            />
          )}

          {activeTab === 'liquidaciones' && (
            <LiquidacionesView 
              obrasSociales={obrasSociales}
              pacientes={pacientes}
              turnos={turnos}
              liquidaciones={liquidaciones}
              config={config}
              onSaveObrasSociales={handleSaveObrasSociales}
              onSaveLiquidacion={handleSaveLiquidacion}
              onUpdateLiquidacionEstado={handleUpdateLiquidacionEstado}
              onDeleteLiquidacion={handleDeleteLiquidacion}
              subscription={subscription}
              onOpenUpgradeModal={handleOpenUpgrade}
            />
          )}

          {activeTab === 'finanzas' && (
            <FinanzasView 
              sedes={sedes}
              obrasSociales={obrasSociales}
              pacientes={pacientes}
              turnos={turnos}
              liquidaciones={liquidaciones}
              selectedSedeId={selectedSedeId}
              privacyMode={privacyMode}
              subscription={subscription}
              onOpenUpgradeModal={handleOpenUpgrade}
            />
          )}

          {activeTab === 'portal-pacientes' && (
            <PortalTurnosView
              sedes={sedes}
              obrasSociales={obrasSociales}
              turnos={turnos}
              config={config}
              onSaveTurno={handleSaveTurno}
              onActualizarTurnoEstado={handleActualizarTurnoEstado}
              onDeleteTurno={handleDeleteTurno}
              onBackToApp={() => setActiveTab('dashboard')}
              portalId={portalId}
              onConnectAccount={isSupabaseConfigured && !currentUser?.isDemo ? handleConnectAccount : null}
              isStandalone={false}
            />
          )}

          {activeTab === 'configuracion' && (
            <ConfiguracionView 
              key={`cfg-${configSyncVersion}`}
              config={config}
              sedes={sedes}
              obrasSociales={obrasSociales}
              subscription={subscription}
              onSaveConfig={handleSaveConfig}
              onSaveSedes={handleSaveSedes}
              cloudStatus={cloudStatus}
              onConnectAccount={needsCloudConnection ? handleConnectAccount : null}
              onOpenUpgradeModal={handleOpenUpgrade}
              onSubscriptionUpdated={handlePlanUpdated}
              onOpenLegal={handleOpenLegal}
              isDemo={Boolean(currentUser?.isDemo)}
            />
          )}
          </ErrorBoundary>
        </main>

        {/* Mobile Bottom Navigation Bar */}
        <MobileBottomNav 
          activeTab={activeTab}
          onTabChange={(tab) => {
            setActiveTab(tab);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onOpenMenu={() => setIsMobileMenuOpen(true)}
          turnosWebPendientesCount={turnosWebPendientesCount}
        />

      </div>

      {/* Global Command Palette (Ctrl + K) */}
      <CommandPalette
        isOpen={isSearchOpen}
        onClose={() => setIsSearchOpen(false)}
        pacientes={pacientes}
        onSelectPaciente={(pac) => {
          setSelectedPaciente(pac);
          setActiveTab('pacientes');
        }}
        onNavigateTab={(tab) => {
          setActiveTab(tab);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onOpenNuevoTurno={() => {
          setActiveTab('agenda');
          setIsTurnoModalOpen(true);
        }}
        onTogglePrivacyMode={() => setPrivacyMode(!privacyMode)}
        onToggleDarkMode={() => setIsDarkMode(!isDarkMode)}
      />

      {/* Global Upgrade to PRO Modal */}
      <UpgradeModal
        isOpen={isUpgradeModalOpen}
        onClose={() => setIsUpgradeModalOpen(false)}
        featureReason={upgradeReason}
        onPlanUpdated={handlePlanUpdated}
      />

      {/* Global Auth Modal */}
      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        key={`${authModalMode}-${isAuthModalOpen}`}
          initialMode={authModalMode}
        initialEmail={currentUser?.isDemo ? '' : currentUser?.email || ''}
        onAuthSuccess={handleAuthSuccess}
      />

      {/* Global Legal & Privacy Modal (Ley 25.326 & ARCA) */}
      <LegalModal
        isOpen={isLegalModalOpen}
        onClose={() => setIsLegalModalOpen(false)}
        initialTab={legalModalTab}
      />

      {/* Global Cookie Consent Banner */}
      <CookieConsentBanner onOpenLegal={handleOpenLegal} />

    </div>
  );
}

export function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <ConfirmProvider>
          <AppContent />
        </ConfirmProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}

export default App;
