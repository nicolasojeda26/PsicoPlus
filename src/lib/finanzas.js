// Cálculos financieros puros para PsicoPlus (redondeo seguro a centavos y exclusión de turnos cancelados).

export const roundMoney = (n) => Math.round((Number(n) || 0) * 100) / 100;

export const calcularResumenFinanzas = ({
  turnos = [],
  liquidaciones = [],
  sedes = [],
  selectedSedeId = 'all',
}) => {
  const turnosActivos = turnos.filter((t) => t.estado !== 'Cancelado');
  const turnosEnSede = turnosActivos.filter(
    (t) => selectedSedeId === 'all' || t.sedeId === selectedSedeId
  );

  const cobradosTurnos = turnosEnSede.filter((t) => t.coseguroEstado === 'Cobrado');
  const pendientesTurnos = turnosEnSede.filter(
    (t) => t.coseguroEstado === 'Pendiente' && Number(t.coseguroMonto) > 0
  );

  const totalCosegurosCobrados = roundMoney(
    cobradosTurnos.reduce((acc, curr) => acc + (Number(curr.coseguroMonto) || 0), 0)
  );
  const totalCosegurosPendientes = roundMoney(
    pendientesTurnos.reduce((acc, curr) => acc + (Number(curr.coseguroMonto) || 0), 0)
  );

  const totalOSCobrado = roundMoney(
    liquidaciones
      .filter((l) => l.estado === 'Cobrada')
      .reduce((acc, curr) => acc + (Number(curr.montoBruto) || 0), 0)
  );
  const totalOSLiquidando = roundMoney(
    liquidaciones
      .filter((l) => l.estado === 'Presentada' || l.estado === 'Liquidada')
      .reduce((acc, curr) => acc + (Number(curr.montoBruto) || 0), 0)
  );

  const totalCobradosGlobal = roundMoney(
    turnosActivos
      .filter((t) => t.coseguroEstado === 'Cobrado')
      .reduce((acc, curr) => acc + (Number(curr.coseguroMonto) || 0), 0)
  );

  const ingresosPorSede = sedes.map((sede) => {
    const monto = roundMoney(
      turnosActivos
        .filter((t) => t.sedeId === sede.id && t.coseguroEstado === 'Cobrado')
        .reduce((acc, curr) => acc + (Number(curr.coseguroMonto) || 0), 0)
    );
    const porcentaje = totalCobradosGlobal > 0 ? Math.round((monto / totalCobradosGlobal) * 100) : 0;
    return { sede, monto, porcentaje };
  });

  const sumarMedio = (medio) =>
    roundMoney(
      cobradosTurnos
        .filter((t) => t.medioPago === medio)
        .reduce((acc, t) => acc + (Number(t.coseguroMonto) || 0), 0)
    );

  return {
    totalCosegurosCobrados,
    totalCosegurosPendientes,
    totalOSCobrado,
    totalOSLiquidando,
    ingresosPorSede,
    efectivoTotal: sumarMedio('Efectivo'),
    transferenciaTotal: sumarMedio('Transferencia'),
    mercadoPagoTotal: sumarMedio('Mercado Pago'),
    turnosActivosEnSede: turnosEnSede,
  };
};
