import { createApp, type AppDependencies } from "../src/app.ts";

export function createVercelHandler(dependencies: AppDependencies = {}) {
  const { app } = createApp(dependencies);

  return {
    fetch(request: Request): Response | Promise<Response> {
      return app.fetch(request);
    },
  };
}

export default createVercelHandler();
