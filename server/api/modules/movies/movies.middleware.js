import _ from "lodash";

export function sendMoviesListWithPagination({ moviesStore }) {
	return (request, response) => {
		const search = request.query.search;
		const sort = request.query.sort;
		const pageSize = request.query.page_size;
		const page = request.query.page;

		const iteratees = [ "title" ];
		const orders = [ "asc" ];
		if (sort === "date-added") {
			iteratees.unshift("date_added");
			orders.unshift("desc");
		}

		const movies = _.orderBy(moviesStore.search({ search }), iteratees, orders);
		const begin = pageSize * (page - 1);
		const end = begin + pageSize;

		response.status(200).json({
			page: page,
			page_size: pageSize,
			total_pages: Math.ceil(movies.length / pageSize),
			total_movies: movies.length,
			movies: movies.slice(begin, end),
		});
	};
}

export function sendMovieFile({ moviesStore, configLoader, logger }, { download = false } = {}) {
	return (request, response, next) => {
		const movie = moviesStore.get({ id: request.params.id });
		if (!movie) {
			return next();
		}
		const root = configLoader.getValue("storage.moviesDirectory");
		if (download) {
			response.on("finish", () => {
				logger.log("debug", `${request.auth.user} stops download '${movie.file_name}'`);
			});
			return response.download(movie.file_name, { root });
		}

		response.sendFile(movie.file_name, {
			root,
			index: false,
			headers: {
				// Les plages désignent les octets du fichier tel qu'il est sur le disque.
				"Cache-Control": "private, no-cache, no-transform",
				"Content-Disposition": "inline",
				// Un fichier importé peut avoir un type autre que vidéo.
				"Content-Security-Policy": "sandbox",
			},
		}, error => {
			if (!error || error.code === "ECONNABORTED" || error.syscall === "write") {
				return;
			}
			if (response.headersSent) {
				return response.destroy(error);
			}
			response.removeHeader("Content-Disposition");
			response.removeHeader("Content-Type");
			response.removeHeader("Content-Length");
			if (error.status === 416 || error.status === 412) {
				return response.status(error.status).end();
			}
			if (error.status === 404 || error.code === "EISDIR") {
				return next();
			}
			return next(error);
		});
	};
}
