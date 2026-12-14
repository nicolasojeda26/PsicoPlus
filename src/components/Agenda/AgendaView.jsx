import React, { useState } from 'react';
import { 
  Calendar as CalendarIcon, 
  Plus, 
  Clock, 
  CheckCircle2, 
  XCircle, 
  MessageCircle, 
  Filter, 
  DollarSign,
  Share2,
  Check
} from 'lucide-react';
import { todayISO } from '../../lib/dates';
import { portalUrl } from '../../services/portalCloud';
import { generateWhatsappLink, createReminderMessage, extractOnlineLink } from '../../services/whatsapp';
import { copyToClipboard } from '../../lib/clipboard';
import { useToast } from '../Common/useToast';
import { useConfirm } from '../Common/useConfirm';

export const AgendaView = ({
  sedes,
  obrasSociales,
  pacientes,
  turnos,
  config,
  selectedSedeId,
  privacyMode,
  onSaveTurno,
  onDeleteTurno,
  onActualizarTurnoEstado,
  onOpenPacienteDetalle,
  isModalOpen,
  onCloseModal,
  onOpenNuevoTurno,
  portalId = null,
  onOpenPortal = null
}) => {
  const toast = useToast();
  const confirmDialog = useConfirm();
  const [localSede, setLocalSede] = useState(null);
  const [lastPropSede, setLastPropSede] = useState(selectedSedeId);
  if (selectedSedeId !== lastPropSede) {
    setLastPropSede(selectedSedeId);
    setLocalSede(null);
  }
  const filterSede = localSede ?? (selectedSedeId || 'all');
  const setFilterSede = (val) => setLocalSede(val);

  const [filterEstado, setFilterEstado] = useState('all');
  const [selectedFecha, setSelectedFecha] = useState(todayISO());
  const [agendaViewMode, setAgendaViewMode] = useState('list'); // 'grid' | 'list'
  const [editingTurno, setEditingTurno] = useState(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const defaultSedeId = sedes[0]?.id || '';

  // Form State para Nuevo / Editar Turno
  const [formPacienteId, setFormPacienteId] = useState(pacientes[0]?.id || '');
  const [formFecha, setFormFecha] = useState(todayISO());
  const [formHoraInicio, setFormHoraInicio] = useState('15:00');
  const [formHoraFin, setFormHoraFin] = useState('15:45');
  const [formSedeId, setFormSedeId] = useState(defaultSedeId);
  const [formModalidad, setFormModalidad] = useState('Presencial');
  const [formEstado, setFormEstado] = useState('Confirmado');
  const [formCoseguroMonto, setFormCoseguroMonto] = useState(pacientes[0]?.coseguroPactado ?? 0);
  const [formCoseguroEstado, setFormCoseguroEstado] = useState('Pendiente');
  const [formMedioPago, setFormMedioPago] = useState('Efectivo');
  const [formNotas, setFormNotas] = useState('');

  // Al seleccionar paciente en el modal, auto-completar coseguro y sede habitual
  const handlePacienteChange = (pacId) => {
    setFormPacienteId(pacId);
    const pac = pacientes.find(p => p.id === pacId);
    if (pac) {
      const validSede = sedes.some(s => s.id === pac.sedeHabitualId) ? pac.sedeHabitualId : defaultSedeId;
      setFormSedeId(validSede);
      setFormCoseguroMonto(pac.coseguroPactado !== undefined ? pac.coseguroPactado : 0);
    }
  };

  const handleOpenEdit = (turno) => {
    setEditingTurno(turno);
    setFormPacienteId(turno.pacienteId);
    setFormFecha(turno.fecha);
    setFormHoraInicio(turno.horaInicio);
    setFormHoraFin(turno.horaFin);
    setFormSedeId(turno.sedeId || defaultSedeId);
    setFormModalidad(turno.modalidad);
    setFormEstado(turno.estado);
    setFormCoseguroMonto(turno.coseguroMonto || 0);
    setFormCoseguroEstado(turno.coseguroEstado || 'Pendiente');
    setFormMedioPago(turno.medioPago || 'Efectivo');
    setFormNotas(turno.notas || '');
    onOpenNuevoTurno();
  };

  const handleResetForm = () => {
    setEditingTurno(null);
    const firstPac = pacientes[0];
    setFormPacienteId(firstPac?.id || '');
    setFormFecha(selectedFecha || todayISO());
    setFormHoraInicio('15:00');
    setFormHoraFin('15:45');
    setFormSedeId(
      firstPac && sedes.some(s => s.id === firstPac.sedeHabitualId)
        ? firstPac.sedeHabitualId
        : defaultSedeId
    );
    setFormModalidad('Presencial');
    setFormEstado('Confirmado');
    setFormCoseguroMonto(firstPac?.coseguroPactado ?? 0);
    setFormCoseguroEstado('Pendiente');
    setFormMedioPago('Efectivo');
    setFormNotas('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formPacienteId) {
      toast.showError('Por favor, seleccioná un paciente.');
      return;
    }
    if (formHoraFin && formHoraInicio && formHoraFin <= formHoraInicio) {
      toast.showError('La hora de fin tiene que ser posterior a la de inicio.');
      return;
    }

    // Aviso de superposición: el profesional no puede estar en dos turnos a la vez (en ninguna sede).
    if (formEstado !== 'Cancelado' && formHoraInicio) {
      const aMin = (h) => { const [hh, mm] = String(h).split(':').map(Number); return hh * 60 + (mm || 0); };
      const dur = Number(config?.duracionTurnoMinutos) || 45;
      const ini = aMin(formHoraInicio);
      const fin = formHoraFin ? aMin(formHoraFin) : ini + dur;
      const choque = turnos.find(t => {
        if (t.id === editingTurno?.id || t.fecha !== formFecha || t.estado === 'Cancelado' || !t.horaInicio) return false;
        const tIni = aMin(t.horaInicio);
        const tFin = t.horaFin ? aMin(t.horaFin) : tIni + dur;
        return ini < tFin && tIni < fin;
      });
      if (choque) {
        const quien = pacientes.find(p => p.id === choque.pacienteId)?.nombreCompleto || choque.pacienteNombre || 'otro paciente';
        const ok = await confirmDialog.confirm({
          title: 'Superposición horaria detectada',
          message: `Ya hay un turno de ${quien} de ${choque.horaInicio} a ${choque.horaFin || '?'} ese día. ¿Querés agendarlo igual?`,
          confirmText: 'Agendar igual',
        });
        if (!ok) return;
      }
    }

    const nuevoTurnoData = {
      id: editingTurno ? editingTurno.id : `turno-${Date.now()}`,
      pacienteId: formPacienteId,
      fecha: formFecha,
      horaInicio: formHoraInicio,
      horaFin: formHoraFin,
      sedeId: formSedeId || defaultSedeId,
      modalidad: formModalidad,
      estado: formEstado,
      coseguroMonto: Number(formCoseguroMonto) || 0,
      coseguroEstado: formCoseguroEstado,
      medioPago: formMedioPago,
      notas: formNotas,
    };

    onSaveTurno(nuevoTurnoData);
    toast.showSuccess(editingTurno ? 'Turno actualizado.' : 'Turno agendado correctamente.');
    onCloseModal();
    handleResetForm();
  };

  const handleCopyPortalLink = async () => {
    // El link tiene que llevar el id de la cuenta; sin él, el paciente ve un aviso de link viejo.
    if (!portalId) {
      if (onOpenPortal) onOpenPortal();
      return;
    }
    const url = portalUrl(portalId);
    const ok = await copyToClipboard(url);
    if (ok) {
      setCopiedLink(true);
      toast.showSuccess('Enlace de reservas copiado.');
      setTimeout(() => setCopiedLink(false), 2000);
    } else {
      toast.showError('No se pudo copiar automáticamente el enlace.');
    }
  };

  // Filtrado de turnos
  const filteredTurnos = turnos.filter(t => {
    const matchesSede = filterSede === 'all' || t.sedeId === filterSede;
    const matchesEstado = filterEstado === 'all' || t.estado === filterEstado;
    const matchesFecha = !selectedFecha || t.fecha === selectedFecha;
    return matchesSede && matchesEstado && matchesFecha;
  }).sort((a, b) => a.horaInicio.localeCompare(b.horaInicio));

  const getSedeById = (id) => sedes.find(s => s.id === id);
  const getPacienteById = (id) => pacientes.find(p => p.id === id);
  const getObraSocialById = (id) => obrasSociales.find(os => os.id === id);

  return (
    <div className="space-y-5 animate-fade-in">
      
      {/* Header de la Agenda */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
                        <span className="text-[13px] font-medium text-emerald-700 dark:text-emerald-300">Control de Turnos</span>
          </div>
          <h2 className="font-serif text-[2.1rem] sm:text-[2.6rem] leading-[1.04] text-slate-900 dark:text-slate-50 flex items-center gap-2.5">
            <div className="hidden" aria-hidden="true">
              <CalendarIcon size={18} />
            </div>
            <span>Agenda Multisede</span>
          </h2>
          <p className="text-[14px] text-slate-500 dark:text-slate-400 mt-2 max-w-2xl">
            Gestión integral de turnos organizados por sede, modalidad y cobranza de coseguros.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start md:self-auto">
          <button 
            onClick={handleCopyPortalLink}
            className="btn btn-secondary text-xs flex items-center gap-1.5 shadow-xs"
            title="Copiar link para que los pacientes reserven online"
          >
            {copiedLink ? <Check size={14} className="text-emerald-600" /> : <Share2 size={14} />}
            <span>{copiedLink ? '¡Enlace copiado!' : 'Link Reservas'}</span>
          </button>

          <button 
            onClick={() => {
              handleResetForm();
              onOpenNuevoTurno();
            }}
            className="btn btn-primary text-xs shadow-sm"
          >
            <Plus size={15} />
            <span>Agendar Turno</span>
          </button>
        </div>
      </div>

      {/* Barra de Filtros y Fechas */}
      <div className="glass-card p-4 sm:p-4.5 rounded-2xl flex flex-wrap items-center justify-between gap-3 shadow-sm border border-emerald-500/15">
        
        {/* Selector de Fecha */}
        <div className="flex flex-wrap items-center gap-2">
          <input 
            type="date"
            value={selectedFecha}
            onChange={(e) => setSelectedFecha(e.target.value)}
            className="input-field py-1.5 px-3 text-xs w-auto font-mono font-semibold"
          />
          <button
            onClick={() => setSelectedFecha(todayISO())}
            className={`btn text-xs py-1.5 px-3 rounded-xl ${selectedFecha === todayISO() ? 'btn-primary' : 'btn-secondary'}`}
          >
            Hoy
          </button>
          <button
            onClick={() => setSelectedFecha('')}
            className={`btn text-xs py-1.5 px-3 rounded-xl ${!selectedFecha ? 'btn-primary' : 'btn-secondary'}`}
          >
            Todos los Días
          </button>
        </div>

        {/* Filtros por Sede y Estado */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <Filter size={13} className="text-emerald-600 dark:text-emerald-400" />
            <select
              value={filterSede}
              onChange={(e) => setFilterSede(e.target.value)}
              className="input-field py-1.5 px-2.5 text-xs w-auto font-medium"
            >
              <option value="all">Todas las Sedes</option>
              {sedes.map(s => (
                <option key={s.id} value={s.id}>{s.nombre.split('-')[0].trim()}</option>
              ))}
            </select>
          </div>

          <select
            value={filterEstado}
            onChange={(e) => setFilterEstado(e.target.value)}
            className="input-field py-1.5 px-2.5 text-xs w-auto font-medium"
          >
            <option value="all">Todos los Estados</option>
            <option value="Solicitado (Web)">🌐 Solicitado (Web)</option>
            <option value="Confirmado">Confirmado</option>
            <option value="Por Confirmar">Por Confirmar</option>
            <option value="Atendido">Atendido</option>
            <option value="Ausente con aviso">Ausente c/ aviso</option>
            <option value="Ausente sin aviso">Ausente s/ aviso</option>
            <option value="Cancelado">Cancelado</option>
          </select>

          {/* View Mode Toggle (Grilla Horaria vs Lista) */}
          <div className="flex items-center gap-1 bg-slate-100 dark:bg-emerald-950/40 p-1 rounded-xl border border-emerald-500/20">
            <button
              type="button"
              onClick={() => setAgendaViewMode('grid')}
              className={`px-3 h-9 sm:h-8 rounded-lg text-xs font-semibold transition-all flex items-center gap-1 ${
                agendaViewMode === 'grid'
                  ? 'bg-white dark:bg-emerald-900/80 text-emerald-800 dark:text-emerald-200 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-white'
              }`}
            >
              <Clock size={12} />
              <span>Grilla Horaria</span>
            </button>
            <button
              type="button"
              onClick={() => setAgendaViewMode('list')}
              className={`px-3 h-9 sm:h-8 rounded-lg text-xs font-semibold transition-all flex items-center gap-1 ${
                agendaViewMode === 'list'
                  ? 'bg-white dark:bg-emerald-900/80 text-emerald-800 dark:text-emerald-200 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-white'
              }`}
            >
              <span>Lista</span>
            </button>
          </div>
        </div>

      </div>

      {/* Lista o Grilla Horaria de Turnos */}
      {filteredTurnos.length === 0 ? (
        <div className="glass-card rounded-2xl text-center py-14 text-slate-400">
          <Clock size={40} className="mx-auto mb-2 text-emerald-500/60" />
          <h3 className="font-semibold text-sm text-slate-700 dark:text-slate-200">No hay turnos para los filtros seleccionados</h3>
          <p className="text-xs text-slate-500 mt-1">Probá cambiando la fecha o agendando un nuevo turno.</p>
        </div>
      ) : agendaViewMode === 'grid' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {filteredTurnos.map((turno) => {
            const pac = getPacienteById(turno.pacienteId);
            const os = pac ? getObraSocialById(pac.obraSocialId) : null;
            const sede = getSedeById(turno.sedeId);
            const pacNombre = pac?.nombreCompleto || turno.pacienteNombre || 'Paciente';
            const pacOs = os?.nombre || turno.pacienteObraSocial || 'Particular';
            const isWebRequested = turno.estado === 'Solicitado (Web)';
            return (
              <div
                key={turno.id}
                className={`glass-card p-4 rounded-2xl flex flex-col justify-between gap-3 border-t-4 ${
                  isWebRequested ? 'border-t-teal-500' : turno.estado === 'Atendido' ? 'border-t-emerald-500' : turno.estado === 'Confirmado' ? 'border-t-sky-500' : turno.estado === 'Por Confirmar' ? 'border-t-amber-500' : 'border-t-rose-500'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200">
                      {turno.horaInicio}–{turno.horaFin}
                    </span>
                    <span className="font-mono text-[11px] text-slate-400">{turno.fecha}</span>
                  </div>
                  <div>
                    <button
                      type="button"
                      onClick={() => pac && onOpenPacienteDetalle(pac)}
                      className={`font-semibold text-sm text-left text-slate-900 dark:text-white hover:text-emerald-600 transition-colors ${privacyMode ? 'privacy-blur' : ''}`}
                    >
                      {pacNombre}
                    </button>
                    <p className="text-[11.5px] text-slate-500 mt-0.5">
                      {pacOs} · {turno.modalidad}{sede ? ` · ${sede.nombre.split('-')[0].trim()}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-100 dark:border-slate-800">
                    <span className={`font-mono font-semibold text-slate-700 dark:text-slate-200 ${privacyMode ? 'privacy-blur' : ''}`}>
                      ${Number(turno.coseguroMonto || 0).toLocaleString('es-AR')}
                    </span>
                    <span className={`status-pill ${
                      isWebRequested || turno.estado === 'Por Confirmar' ? 'warning' :
                      turno.estado === 'Atendido' ? 'success' :
                      turno.estado === 'Confirmado' ? 'info' : 'danger'
                    }`}>
                      {turno.estado}
                    </span>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <select
                    value={turno.estado}
                    onChange={(e) => onActualizarTurnoEstado(turno.id, e.target.value)}
                    aria-label={`Cambiar estado del turno de ${pacNombre}`}
                    className="input-field !min-h-8 py-1 px-2 text-[11.5px] w-auto flex-1 font-medium"
                  >
                    {isWebRequested && <option value="Solicitado (Web)">Solicitado (Web)</option>}
                    <option value="Confirmado">Confirmado</option>
                    <option value="Atendido">Atendido</option>
                    <option value="Por Confirmar">Por Confirmar</option>
                    <option value="Cancelado">Cancelado</option>
                    <option value="Ausente con aviso">Ausente c/ aviso</option>
                    <option value="Ausente sin aviso">Ausente s/ aviso</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => handleOpenEdit(turno)}
                    className="btn btn-secondary !min-h-8 text-[11.5px] py-1 px-2.5"
                  >
                    Editar
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {filteredTurnos.map((turno) => {
            const pac = getPacienteById(turno.pacienteId);
            const os = pac ? getObraSocialById(pac.obraSocialId) : null;
            const sede = getSedeById(turno.sedeId);
            const pacNombre = pac?.nombreCompleto || turno.pacienteNombre || 'Paciente';
            const pacTel = pac?.telefono || turno.pacienteTelefono || '';
            const pacDni = pac?.dni || turno.pacienteDni || '-';
            const pacOs = os?.nombre || turno.pacienteObraSocial || 'Particular';

            const isWebRequested = turno.estado === 'Solicitado (Web)';
            const borderAccent = isWebRequested 
              ? 'border-l-4 border-l-teal-500' 
              : turno.estado === 'Atendido' 
              ? 'border-l-4 border-l-emerald-500' 
              : turno.estado === 'Confirmado' 
              ? 'border-l-4 border-l-sky-500' 
              : turno.estado === 'Por Confirmar' 
              ? 'border-l-4 border-l-amber-500' 
              : 'border-l-4 border-l-rose-500';

            const waLink = pacTel ? generateWhatsappLink(
              pacTel,
              isWebRequested 
                ? `¡Hola ${pacNombre}! Te confirmo tu turno de atención psicológica con ${config.nombre || 'tu profesional'} para el día ${turno.fecha} a las ${turno.horaInicio} hs en ${sede?.nombre || 'el consultorio'}. ¡Nos vemos!`
                : createReminderMessage(config.plantillaMensajeRecordatorio, {
                    pacienteNombre: pacNombre,
                    dia: turno.fecha,
                    hora: turno.horaInicio,
                    sedeNombre: sede?.nombre,
                    modalidad: turno.modalidad,
                    linkOnline: extractOnlineLink(turno.notas)
                  })
            ) : '#';

            return (
              <div 
                key={turno.id}
                className={`glass-card p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 rounded-2xl shadow-sm hover:shadow-md transition-all ${borderAccent} ${
                  isWebRequested 
                    ? 'border-emerald-300 dark:border-emerald-600/50 bg-emerald-50/40 dark:bg-emerald-950/40 ring-1 ring-emerald-500/30' 
                    : ''
                }`}
              >
                
                {/* Bloque Izquierdo: Horario, Paciente, Sede */}
                <div className="flex items-start gap-3.5">
                  
                  {/* Badge de Horario */}
                  <div className="bg-emerald-50/80 dark:bg-emerald-950/50 border border-emerald-500/20 rounded-2xl p-2.5 text-center min-w-[80px] shadow-xs">
                    <span className="text-sm font-semibold text-emerald-950 dark:text-emerald-200 font-mono block">
                      {turno.horaInicio}
                    </span>
                    <span className="text-[11px] text-emerald-700/80 dark:text-emerald-400/80 font-semibold block">
                      {turno.horaFin}
                    </span>
                    <span className="text-[10.5px] font-medium text-slate-400 dark:text-slate-500 mt-0.5 block font-mono">
                      {turno.fecha}
                    </span>
                  </div>

                  {/* Datos del Paciente */}
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 
                        onClick={() => pac && onOpenPacienteDetalle(pac)}
                        className={`font-semibold text-sm text-slate-900 dark:text-white hover:text-emerald-600 transition-colors cursor-pointer ${privacyMode ? 'privacy-blur' : ''}`}
                      >
                        {pacNombre}
                      </h3>
                      
                      {sede && (
                        <span className={`badge ${sede.badgeClass} text-[11px]`}>
                          {sede.nombre.split('-')[0].trim()}
                        </span>
                      )}

                      <span className={`status-pill ${
                        turno.estado === 'Solicitado (Web)' ? 'warning' :
                        turno.estado === 'Atendido' ? 'success' :
                        turno.estado === 'Confirmado' ? 'info' :
                        turno.estado === 'Por Confirmar' ? 'warning' :
                        'danger'
                      }`}>
                        {turno.estado}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className={privacyMode ? 'privacy-blur' : ''}><strong>DNI:</strong> {pacDni}</span>
                      <span>•</span>
                      <span><strong>Cobertura:</strong> {pacOs}</span>
                      <span>•</span>
                      <span><strong>Modalidad:</strong> {turno.modalidad}</span>
                    </div>

                    {/* Coseguro */}
                    <div className="flex flex-wrap items-center gap-2 text-xs pt-0.5">
                      <span className={`inline-flex items-center gap-1 font-semibold text-slate-800 dark:text-slate-200 ${privacyMode ? 'privacy-blur' : ''}`}>
                        <DollarSign size={13} className="text-emerald-600" />
                        Coseguro: ${turno.coseguroMonto?.toLocaleString('es-AR') || 0}
                      </span>
                      <span className={`badge text-[11px] ${
                        turno.coseguroEstado === 'Cobrado' 
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-300/40 font-semibold' 
                          : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-300/40 font-semibold'
                      }`}>
                        {turno.coseguroEstado} ({turno.medioPago})
                      </span>
                    </div>

                    {turno.notas && (
                      <p className={`text-[12px] text-slate-500 dark:text-slate-400 italic ${privacyMode ? 'privacy-blur' : ''}`}>
                        💬 {turno.notas}
                      </p>
                    )}
                  </div>
                </div>

                {/* Acciones del Turno */}
                <div className="flex flex-wrap items-center gap-2 self-end md:self-center">
                  
                  {isWebRequested && (
                    <button
                      onClick={() => onActualizarTurnoEstado(turno.id, 'Confirmado')}
                      className="btn btn-primary text-xs py-1.5 px-3.5 shadow-sm"
                      title="Aprobar solicitud web y confirmar turno"
                    >
                      <CheckCircle2 size={14} />
                      <span>Aprobar</span>
                    </button>
                  )}

                  <select
                    value={turno.estado}
                    onChange={(e) => onActualizarTurnoEstado(turno.id, e.target.value)}
                    aria-label={`Estado del turno de ${pacNombre}`}
                    className="input-field py-1.5 px-2.5 text-xs w-auto font-semibold"
                  >
                    {isWebRequested && <option value="Solicitado (Web)">Solicitado (Web)</option>}
                    <option value="Confirmado">Confirmado</option>
                    <option value="Atendido">Atendido</option>
                    <option value="Por Confirmar">Por Confirmar</option>
                    <option value="Cancelado">Cancelado</option>
                    <option value="Ausente con aviso">Ausente c/ Aviso</option>
                    <option value="Ausente sin aviso">Ausente s/ Aviso</option>
                  </select>

                  {pacTel && (
                    <a
                      href={waLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-whatsapp text-xs py-1.5 px-3.5"
                      title="Enviar recordatorio por WhatsApp"
                    >
                      <MessageCircle size={13} />
                      <span>WhatsApp</span>
                    </a>
                  )}

                  <button
                    onClick={() => handleOpenEdit(turno)}
                    className="btn btn-secondary text-xs py-1.5 px-3"
                    title="Editar detalles del turno"
                  >
                    <span>Editar</span>
                  </button>

                  <button
                    onClick={async () => {
                      const ok = await confirmDialog.confirm({
                        title: 'Eliminar turno',
                        message: `¿Querés eliminar el turno de ${pacNombre} (${turno.fecha} ${turno.horaInicio} hs)?`,
                        confirmText: 'Eliminar',
                        danger: true,
                      });
                      if (ok) {
                        onDeleteTurno(turno.id);
                      }
                    }}
                    aria-label={`Eliminar turno de ${pacNombre}`}
                    className="p-2 text-slate-400 hover:text-rose-500 rounded-xl hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                    title="Eliminar turno"
                  >
                    <XCircle size={17} />
                  </button>
                </div>

              </div>
            );
          })}
        </div>
      )}

      {/* MODAL: Nuevo / Editar Turno */}
      {isModalOpen && (
        <div className="modal-backdrop">
          <div className="card max-w-lg w-full p-5 sm:p-6 shadow-[var(--shadow-hover)] space-y-4 max-h-[90vh] overflow-y-auto">
            
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-base font-semibold font-display text-slate-900 dark:text-white">
                {editingTurno ? 'Editar Turno' : 'Agendar Nuevo Turno'}
              </h3>
              <button onClick={onCloseModal} aria-label="Cerrar modal de turno" className="text-slate-400 hover:text-slate-600">
                <XCircle size={18} />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3.5">
              
              {/* Paciente */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Paciente *
                </label>
                <select
                  value={formPacienteId}
                  onChange={(e) => handlePacienteChange(e.target.value)}
                  className="input-field text-xs"
                  required
                >
                  <option value="">Selecciona un paciente...</option>
                  {pacientes.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.nombreCompleto} (DNI: {p.dni || 'Sin DNI'})
                    </option>
                  ))}
                </select>
              </div>

              {/* Sede y Modalidad */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Sede de Atención *
                  </label>
                  <select
                    value={formSedeId}
                    onChange={(e) => setFormSedeId(e.target.value)}
                    className="input-field text-xs"
                  >
                    {sedes.map(s => (
                      <option key={s.id} value={s.id}>{s.nombre}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Modalidad
                  </label>
                  <select
                    value={formModalidad}
                    onChange={(e) => setFormModalidad(e.target.value)}
                    className="input-field text-xs"
                  >
                    <option value="Presencial">Presencial</option>
                    <option value="Online">Online (Videollamada)</option>
                    <option value="Domicilio">Domicilio</option>
                  </select>
                </div>
              </div>

              {/* Fecha y Horarios */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Fecha *
                  </label>
                  <input
                    type="date"
                    value={formFecha}
                    onChange={(e) => setFormFecha(e.target.value)}
                    className="input-field font-mono text-xs"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Hora Inicio
                  </label>
                  <input
                    type="time"
                    value={formHoraInicio}
                    onChange={(e) => setFormHoraInicio(e.target.value)}
                    className="input-field font-mono text-xs"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Hora Fin
                  </label>
                  <input
                    type="time"
                    value={formHoraFin}
                    onChange={(e) => setFormHoraFin(e.target.value)}
                    className="input-field font-mono text-xs"
                  />
                </div>
              </div>

              {/* Estado y Coseguro */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Estado
                  </label>
                  <select
                    value={formEstado}
                    onChange={(e) => setFormEstado(e.target.value)}
                    className="input-field text-xs"
                  >
                    <option value="Confirmado">Confirmado</option>
                    <option value="Por Confirmar">Por Confirmar</option>
                    <option value="Atendido">Atendido</option>
                    <option value="Ausente con aviso">Ausente c/ aviso</option>
                    <option value="Ausente sin aviso">Ausente s/ aviso</option>
                    <option value="Cancelado">Cancelado</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Coseguro ($)
                  </label>
                  <input
                    type="number"
                    value={formCoseguroMonto}
                    onChange={(e) => setFormCoseguroMonto(e.target.value)}
                    className="input-field font-mono text-xs"
                    placeholder="0"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Estado Cobro
                  </label>
                  <select
                    value={formCoseguroEstado}
                    onChange={(e) => setFormCoseguroEstado(e.target.value)}
                    className="input-field text-xs"
                  >
                    <option value="Pendiente">Pendiente</option>
                    <option value="Cobrado">Cobrado</option>
                  </select>
                </div>
              </div>

              {/* Medio de pago */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Medio de Pago
                </label>
                <select
                  value={formMedioPago}
                  onChange={(e) => setFormMedioPago(e.target.value)}
                  className="input-field text-xs"
                >
                  <option value="Efectivo">Efectivo (en consultorio)</option>
                  <option value="Transferencia">Transferencia Bancaria (Alias/CBU)</option>
                  <option value="Mercado Pago">Mercado Pago</option>
                  <option value="OSDE 100%">100% Cubierto por Obra Social</option>
                </select>
              </div>

              {/* Notas del turno */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Observaciones / Notas (o Link de Meet)
                </label>
                <textarea
                  value={formNotas}
                  onChange={(e) => setFormNotas(e.target.value)}
                  rows={2}
                  className="input-field text-xs"
                  placeholder="Ej: Traer pedido médico de IOSCOR, o https://meet.google.com/..."
                />
              </div>

              {/* Botones de acción */}
              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={onCloseModal}
                  className="btn btn-secondary text-xs"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="btn btn-primary text-xs"
                >
                  {editingTurno ? 'Guardar Cambios' : 'Agendar Turno'}
                </button>
              </div>

            </form>

          </div>
        </div>
      )}

    </div>
  );
};
