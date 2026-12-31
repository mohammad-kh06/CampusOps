import { useEffect, useState } from "react";

type HealthResponse = {
  status: string;
  database: string;
  dbTimeUtc?: string;
};

function App() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const apiUrl = import.meta.env.VITE_API_URL || "http://localhost:3000";
    fetch(`${apiUrl}/api/health`)
      .then((res) => res.json())
      .then((data: HealthResponse) => setHealth(data))
      .catch(() => setError("Could not reach the backend server."));
  }, []);

  return (
    <main className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-md border border-slate-200">
        <h1 className="text-2xl font-bold text-slate-900">CampusOps</h1>
        <p className="mt-1 text-sm text-slate-600">Local setup status check</p>

        <div className="mt-5 rounded-lg p-4 bg-slate-100 text-sm">
          {error ? (
            <p className="text-red-700 font-medium">{error}</p>
          ) : !health ? (
            <p className="text-slate-600">Checking backend &amp; database...</p>
          ) : (
            <div className="space-y-1">
              <p className="font-semibold text-emerald-700">
                API: {health.status} | DB: {health.database}
              </p>
              {health.dbTimeUtc && (
                <p className="text-slate-600">
                  DB time (UTC): {health.dbTimeUtc}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </main>
  );
}

export default App;
