export const counters = [
	{ key: "downloads", label: "Téléchargements", icon: "file_download" },
	{ key: "viewings", label: "Visionnages", icon: "play_arrow" },
];

const numberFormat = new Intl.NumberFormat("fr");

export function formatCount(value) {
	return numberFormat.format(value);
}
