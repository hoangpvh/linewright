import { startMonitoring } from "@/monitoring/report";

const { errorDsn, environment, release } = document.documentElement.dataset;
if (errorDsn) startMonitoring({ dsn: errorDsn, environment, release });
