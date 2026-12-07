/** Autorización del robot de Apps Script: cabecera "Authorization: Bearer <ROBOT_TOKEN>". */
export function esRobot(req: Request): boolean {
  const t = process.env.ROBOT_TOKEN || '';
  if (t.length < 16) return false;
  const h = req.headers.get('authorization') || '';
  return h === 'Bearer ' + t;
}
