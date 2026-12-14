import { getSiteUrl } from '../lib/site.js';

// Utilidades de WhatsApp para Argentina (formateo de números y plantillas)

export const formatArgentinaPhoneForWhatsapp = (phone) => {
  if (!phone) return '';
  // Quitar espacios, guiones, paréntesis y caracteres no numéricos (conservando + inicial)
  let cleaned = String(phone).trim().replace(/[^\d+]/g, '');
  if (!cleaned) return '';

  // Si ya tiene el +549 o 549, limpiar el +
  if (cleaned.startsWith('+549')) {
    return cleaned.slice(1);
  }
  if (cleaned.startsWith('549')) {
    return cleaned;
  }
  if (cleaned.startsWith('+54')) {
    cleaned = cleaned.slice(3);
  } else if (cleaned.startsWith('54') && cleaned.length >= 12) {
    cleaned = cleaned.slice(2);
  } else if (cleaned.startsWith('+')) {
    // Número internacional no argentino: devolver sin '+'
    return cleaned.slice(1);
  }

  // Quitar 0 inicial de característica interurbana (ej: 0379 -> 379, 011 -> 11)
  if (cleaned.startsWith('0')) {
    cleaned = cleaned.slice(1);
  }

  // En Argentina, un número celular local con "15" tiene siempre 12 dígitos:
  // característica (11 de 2 dígitos, o 3/4 dígitos del interior) + "15" + abonado = 12 dígitos.
  // Nunca eliminar "15" de números ya normalizados de 10 dígitos (ej: 3794152233).
  if (cleaned.length === 12) {
    if (cleaned.startsWith('1115')) {
      cleaned = '11' + cleaned.slice(4);
    } else if (cleaned.slice(3, 5) === '15') {
      cleaned = cleaned.slice(0, 3) + cleaned.slice(5);
    } else if (cleaned.slice(4, 6) === '15') {
      cleaned = cleaned.slice(0, 4) + cleaned.slice(6);
    }
  }

  return '549' + cleaned;
};

/** Extrae solo una URL real (Meet, Zoom, etc.) de las notas del turno, sin filtrar notas clínicas. */
export const extractOnlineLink = (notas) => {
  const match = String(notas || '').match(/https?:\/\/[^\s"'<>]+/i);
  return match ? match[0] : '';
};

export const generateWhatsappLink = (phone, message) => {
  const cleanPhone = formatArgentinaPhoneForWhatsapp(phone);
  const encodedMsg = encodeURIComponent(message);
  return `https://wa.me/${cleanPhone}?text=${encodedMsg}`;
};

export const createReminderMessage = (template, { pacienteNombre, dia, hora, sedeNombre, modalidad, linkOnline }) => {
  let text = template || '¡Hola {nombre}! Te recuerdo nuestro turno de psicología el {dia} a las {hora} hs en {sede}. Por favor, confirmá tu asistencia. ¡Saludos!';
  
  text = text.replaceAll('{nombre}', pacienteNombre || 'estimado/a');
  text = text.replaceAll('{dia}', dia || 'el día acordado');
  text = text.replaceAll('{hora}', hora || '');
  
  if (modalidad === 'Online' && linkOnline) {
    text = text.replaceAll('{sede}', `modalidad Online por videollamada (${linkOnline})`);
  } else if (modalidad === 'Online') {
    text = text.replaceAll('{sede}', 'modalidad Online por videollamada');
  } else {
    text = text.replaceAll('{sede}', sedeNombre || 'el consultorio');
  }

  return text;
};

export const createOrderAlertMessage = (template, { pacienteNombre, obraSocialNombre, sesionesRestantes, sesionesDisponibles } = {}) => {
  let text = template || '¡Hola {nombre}! Te comento que te quedan {restantes} sesiones de tu orden médica de {obra_social}. Te sugiero solicitar un nuevo pedido a tu médico. ¡Gracias!';
  const count = sesionesRestantes !== undefined ? sesionesRestantes : sesionesDisponibles !== undefined ? sesionesDisponibles : 0;
  
  text = text.replaceAll('{nombre}', pacienteNombre || 'estimado/a');
  text = text.replaceAll('{obra_social}', obraSocialNombre || 'tu obra social');
  text = text.replaceAll('{restantes}', count.toString());

  return text;
};

export const createFacturaNotificationMessage = ({ config, factura, pacienteNombre }) => {
  const profesional = config?.nombre || 'tu profesional';
  const totalStr = Number(factura.total || 0).toLocaleString('es-AR', { minimumFractionDigits: 2 });
  const numero = factura.numeroFactura || '0001';
  const tipo = factura.tipoComprobante || 'Factura';

  return `¡Hola ${pacienteNombre || ''}! Te saluda ${profesional}. Adjunto tu comprobante ${tipo} Nº ${numero} correspondiente a tus sesiones de psicología por un total de $${totalStr}. ¡Muchas gracias!`;
};

export const createTurnoConfirmadoMessage = ({ config, pacienteNombre, dia, hora, sedeNombre, modalidad, linkOnline }) => {
  const profesional = config?.nombre || 'tu profesional';
  let lugar = sedeNombre || 'el consultorio';
  if (modalidad === 'Online' && linkOnline) {
    lugar = `Online vía Meet (${linkOnline})`;
  }

  return `¡Hola ${pacienteNombre || ''}! Te confirmo tu turno de atención psicológica con ${profesional} para el día ${dia} a las ${hora} hs en ${lugar}. ¡Nos vemos!`;
};

export const createPortalShareMessage = ({ config, portalUrl }) => {
  const profesional = config?.nombre || 'tu profesional';
  const titulo = config?.titulo || 'Lic. en Psicología';
  const url = portalUrl || `${getSiteUrl()}/?portal=paciente`;

  return `¡Hola! Te comparto el enlace de reservas online de ${profesional} (${titulo}) para que puedas elegir el día y horario que mejor te quede para tu turno:\n\n👉 ${url}\n\n¡Cualquier consulta estoy a tu disposición!`;
};


