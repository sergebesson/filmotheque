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

export function sendMovieFile(
		{ moviesStore, statisticsStore, configLoader, logger },
		{ download = false } = {},
) {
	return (request, response, next) => {
		const movie = moviesStore.get({ id: request.params.id });
		if (!movie) {
			return next();
		}
		const root = configLoader.getValue("storage.moviesDirectory");
		if (download) {
			return response.download(movie.file_name, { root, index: false }, error => {
				if (error) {
					return handleMovieFileError(error, response, next);
				}
				if (request.method !== "GET" || !containsWholeFile(response)) {
					return;
				}

				const recordDownload = () => {
					logger.log("debug", `Movie download completed: ${JSON.stringify(movie.file_name)}`);
					statisticsStore.increment({
						tmdbId: movie.themoviedb_id, uuid: request.auth.uuid, counter: "downloads",
					}).catch(() => logger.log("error", "Could not record completed movie download"));
				};
				// Express peut signaler la fin de la lecture avant la fin de l’envoi HTTP.
				if (response.writableFinished) {
					recordDownload();
				} else {
					response.once("finish", recordDownload);
				}
			});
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
		}, error => handleMovieFileError(error, response, next));
	};
}

function containsWholeFile(response) {
	if (response.statusCode === 200) {
		return true;
	}
	if (response.statusCode !== 206) {
		return false;
	}
	const range = /^bytes 0-(\d+)\/(\d+)$/.exec(response.getHeader("Content-Range"));
	return range !== null && Number(range[1]) + 1 === Number(range[2]);
}

function handleMovieFileError(error, response, next) {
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
}

export function recordMovieViewing({ moviesStore, statisticsStore, logger }) {
	return async(request, response, next) => {
		const movie = moviesStore.get({ id: request.params.id });
		if (!movie) {
			return next();
		}
		try {
			await statisticsStore.recordViewing({
				tmdbId: movie.themoviedb_id,
				uuid: request.auth.uuid,
			});
			return response.status(204).end();
		} catch {
			logger.log("error", "Could not record movie viewing");
			return response.status(500).end();
		}
	};
}
