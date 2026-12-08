export const dashboardKey = "dashboard";

export function useDashboard() {
  const result = useFetch("/api/dashboard", { key: dashboardKey });
  refreshWhenTimeZoneArrives(() => result.refresh());
  return result;
}

export function refreshDashboard() {
  return refreshNuxtData(dashboardKey);
}
