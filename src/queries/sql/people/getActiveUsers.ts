export interface ActiveUsersRow {
  day: string;
  dau: number;
  wau: number;
  mau: number;
}

export async function getActiveUsers(
  _websiteId: string,
  _startDate: Date,
  _endDate: Date,
  _timezone: string,
): Promise<ActiveUsersRow[]> {
  return [];
}
