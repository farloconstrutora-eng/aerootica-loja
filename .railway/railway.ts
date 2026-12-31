import { defineRailway, github, project, service } from "railway/iac";
// This repository manages only its own resources in the environment. Other
// repositories export their own partial name.
// See https://docs.railway.com/infrastructure-as-code#multi-repo-projects
export const partial = "aerootica-loja";
export default defineRailway(() => {
  const aerooticaLoja = service("aerootica-loja", {
    source: github("farloconstrutora-eng/aerootica-loja", { branch: "main", checkSuites: false }),
    build: { buildEnvironment: "V3", builder: "RAILPACK" },
    start: "node server/index.js",
    deploy: { drainingSeconds: 30 }, // tempo para terminar as requisições antes de trocar de versão
    healthcheck: "/api/saude",
    healthcheckTimeout: 120,
    replicas: { "iad": 1 },
  });

  return project("aerootica-loja", {
    variables: { managed: false },
    resources: [aerooticaLoja],
  });
});
