export const formatHour = (hour: number) => String(hour).padStart(2, '0') + ':00';
export const formatWindow = ({ startHour, endHour }: { startHour: number; endHour: number }) =>
  `${formatHour(startHour)}–${formatHour(endHour)}`;
