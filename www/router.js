import { createRouter, createWebHashHistory } from "vue-router";
import { meStore } from "./stores/me.store.js";
import MovieList from "./modules/movie-list/movie-list.vue";
import MovieListToolsBar from "./modules/movie-list/components/movie-list-tools-bar.vue";

const Users = () => import("./modules/users/users.vue");
const UserToolsBar = () => import("./modules/users/components/user-tools-bar.vue");
const UserDetail = () => import("./modules/users/components/user-detail.vue");
const UserTransfer = () => import("./modules/users/user-transfer.vue");
const UserTransferToolsBar = () => import("./modules/users/components/user-transfer-tools-bar.vue");
const Statistics = () => import("./modules/statistics/statistics.vue");
const StatisticsToolsBar = () => import("./modules/statistics/components/statistics-tools-bar.vue");

const router = createRouter({
	history: createWebHashHistory(),
	routes: [{
		name: "home", path: "/", redirect: "/movies",
	}, {
		name: "movies", path: "/movies",
		components: { "tools-bar": MovieListToolsBar, main: MovieList },
	}, {
		name: "users", path: "/users", redirect: { name: "users-list" },
		meta: { requiresAdmin: true },
		components: { "tools-bar": UserToolsBar, main: Users },
		children: [{
			name: "users-list", path: "list",
		}, {
			name: "users-edit", path: "edit/:name", component: UserDetail, props: true,
		}, {
			name: "users-create", path: "create", component: UserDetail, props: { createMode: true },
		}],
	}, {
		name: "users-transfer", path: "/users/transfer",
		meta: { requiresAdmin: true },
		components: { "tools-bar": UserTransferToolsBar, main: UserTransfer },
	}, {
		name: "statistics", path: "/statistics",
		meta: { requiresAdmin: true },
		components: { "tools-bar": StatisticsToolsBar, main: Statistics },
	}],
});

router.beforeEach(async to => {
	if (!to.meta.requiresAdmin) { return; }
	await meStore.ensureLoaded();
	if (meStore.isAdmin !== true) { return { name: "home", replace: true }; }
});

export { router };
