#!/usr/bin/env bash
set -euo pipefail

usage() {
    printf 'Usage : %s REVISION --ssh UTILISATEUR@HOTE --dest /chemin/absolu\n' "${0##*/}" >&2
    exit 2
}

fail() {
    printf 'Déploiement : %s\n' "$*" >&2
    exit 1
}

(( $# > 0 )) || usage
revision=$1
shift
[[ -n "$revision" && "$revision" != -* ]] || usage

ssh_target=
dest=
while (( $# > 0 )); do
    (( $# >= 2 )) && [[ -n "$2" && "$2" != -* ]] || usage
    case "$1" in
        --ssh) [[ -z "$ssh_target" ]] || usage; ssh_target=$2 ;;
        --dest) [[ -z "$dest" ]] || usage; dest=$2 ;;
        *) usage ;;
    esac
    shift 2
done

[[ -n "$ssh_target" && "$dest" == /* && "$dest" != */ ]] || usage
case "${dest##*/}" in .|..) usage ;; esac

script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
remote_file=$script_dir/deploy-remote.sh
[[ -r "$remote_file" ]] || fail "Script distant illisible : $remote_file"
remote_script=$(<"$remote_file")

# Le script est prévu pour être appelé depuis la racine du dépôt.
commit=$(git rev-parse --verify --end-of-options "$revision^{commit}")
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM

mkdir -- "$work/source" "$work/payload"
git archive --format=tar "$commit" | tar -xf - -C "$work/source"
(
    cd -- "$work/source"
    npm_config_include=dev npm run client:install
    npm run build
)

source_dir=$work/source
payload=$work/payload
for asset in index.html filmotheque.ico; do
    [[ -s "$source_dir/www/dist/$asset" ]] || fail "Client incomplet : $asset"
done

mkdir -- "$payload/data" "$payload/www"
cp -- "$source_dir/"{index.js,package.json,package-lock.json,.npmrc} "$payload/"
cp -R -- "$source_dir/server" "$payload/"
rm -rf -- "$payload/server/tests"
cp -- "$source_dir/data/configuration.json" "$payload/data/"
cp -R -- "$source_dir/www/dist" "$payload/www/"

(
    cd -- "$payload"
    node --input-type=module - "$commit" <<'JS'
import { readFileSync, writeFileSync } from "node:fs";

const manifest = JSON.parse(readFileSync("package.json", "utf8"));
delete manifest.scripts;
delete manifest.bin;
manifest.filmothequeCommit = process.argv[2];
writeFileSync("package.json", JSON.stringify(manifest, null, 2) + "\n");
JS
)

bundle=$work/filmotheque.tar.gz
tar -czf "$bundle" -C "$payload" .
checksum=$(sha256sum < "$bundle")
checksum=${checksum%% *}

# SSH transmet une commande texte au shell du compte distant.
# Citer chaque argument pour préserver notamment les espaces dans la destination.
shell_quote() {
    local value=$1
    printf "'%s'" "${value//\'/\'\\\'\'}"
}

remote_command="bash -lc $(shell_quote "$remote_script") deploy"
remote_command+=" $(shell_quote "$dest") $(shell_quote "$checksum") $(shell_quote "$commit")"
ssh -T -- "$ssh_target" "$remote_command" < "$bundle"
