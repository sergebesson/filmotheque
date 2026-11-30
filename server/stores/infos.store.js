import fs from "node:fs/promises";
import path from "node:path";
import MarkdownIt from "markdown-it";
import manifest from "../../package.json" with { type: "json" };

const { version } = manifest;
const markdownIt = new MarkdownIt({ html: true });

export class InfosStore {
	#context;
	#logger;
	#flash = "";

	constructor(context) {
		this.#context = context;
		this.#logger = context.logger;
	}

	async initialize() {
		const flashFileName = path.join(import.meta.dirname, "flash.md");
		try {
			await fs.access(flashFileName);
			const flashMarkdown = await fs.readFile(flashFileName, "utf8");
			this.#flash = markdownIt.render(flashMarkdown);
		} catch (error) {
			this.#logger.log("warn", "error read flash", { error: error.message });
		}
	}

	async get() {
		return {
			version,
			number_of_movies: this.#context.moviesStore.count(),
			flash: this.#flash,
		};
	}
}
