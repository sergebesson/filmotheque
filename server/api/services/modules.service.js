import _ from "lodash";
import fastGlob from "fast-glob";
import path from "node:path";
import { pathToFileURL } from "node:url";

export class ModulesService {
	#routeAccessRights = {
		admin: [],
		all: [],
	};

	async initialize({ path: modulesPath, router, context }) {
		/* les modules sont sous la forme :
		{
			<nom du module>: {
				<fichier .module sans le .js>: {
					authorizedRoutes: {
						admin: array de regExp des authorizedRoutes d'administration (facultatif)
						all: array de regExp des routes autorisées pour tout utilisateur logué (facultatif)
					} (obligatoire)
					routerFactory: function permettant de créer un router contenant les routes du modules (obligatoire)
				}
			}
		}
		*/
		const modules = await ModulesService.#loadModules({ modulesPath });

		this.#updateRouteAccessRights({ modules });
		this.#updateRouter({ modules, router, context });
	}

	static async #loadModules({ modulesPath }) {
		const files = await fastGlob("*/*.module.js", { cwd: modulesPath });
		const modules = {};
		for (const file of files) {
			const { dir, name } = path.posix.parse(file);
			const module = await import(pathToFileURL(path.resolve(modulesPath, file)).href);
			(modules[dir] ??= {})[name] = module;
		}
		return modules;
	}

	static #modulesForEach(modules, iterator) {
		for (const [ pathModule, moduleList ] of Object.entries(modules)) {
			for (const module of Object.values(moduleList)) {
				iterator({ module, pathModule });
			}
		}
	}

	#updateRouteAccessRights({ modules }) {
		ModulesService.#modulesForEach(modules, ({ module, pathModule }) => {
			this.#routeAccessRights.admin = this.#routeAccessRights.admin.concat(
				_.get(module, "authorizedRoutes.admin", [])
					.map((routeRegExp) => new RegExp(`^/${pathModule}${routeRegExp}$`)),
			);
			this.#routeAccessRights.all = this.#routeAccessRights.all.concat(
				_.get(module, "authorizedRoutes.all", [])
					.map((routeRegExp) => new RegExp(`^/${pathModule}${routeRegExp}$`)),
			);
		});
	}

	#updateRouter({ modules, router, context }) {
		router.use((request, response, next) => {
			const loginUser = context.usersStore.getUserByName({ name: request.auth.user });
			if (
				this.#routeAccessRights.all.some((routeRegExp) => routeRegExp.test(request.path)) ||
				(loginUser?.isAdmin && this.#routeAccessRights.admin
					.some((routeRegExp) => routeRegExp.test(request.path)))
			) {
				return next();
			}

			response.status(401).json({
				status: 401,
				error_description: "Unauthorized",
			});
		});

		ModulesService.#modulesForEach(modules, ({ module, pathModule }) => {
			if (_.isFunction(module.routerFactory)) {
				router.use(`/${ pathModule }`, module.routerFactory(context));
			}
		});

	}
}
