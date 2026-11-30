#!/usr/bin/env bash
# Exécuté via le shell de connexion SSH. L’archive arrive sur l’entrée standard.
set -euo pipefail

dest=$1
checksum=$2
commit=$3
parent=$(cd -- "$(dirname -- "$dest")" && pwd -P)
name=${dest##*/}
dest=${parent%/}/$name

stage=$(mktemp -d -- "${parent%/}/.$name.deploy.XXXXXXXX")
keep_stage=0
rollback_from=
cleanup() {
    local status=$?
    if [[ -n "$rollback_from" && -d "$rollback_from" ]]; then
        if [[ ! -e "$dest" && ! -L "$dest" ]] && mv -T --no-copy -- "$rollback_from" "$dest"; then
            printf 'Ancienne installation restaurée dans %s\n' "$dest" >&2
        else
            keep_stage=1
            printf 'Restauration impossible. Ancienne installation conservée dans %s\n' "$rollback_from" >&2
        fi
    fi
    if (( keep_stage == 0 )); then
        rm -rf -- "$stage"
    fi
    return "$status"
}
trap cleanup EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM

bundle=$stage/filmotheque.tar.gz
cat > "$bundle"
actual=$(sha256sum < "$bundle")
if [[ "${actual%% *}" != "$checksum" ]]; then
    printf 'Archive incomplète ou altérée.\n' >&2
    exit 1
fi

app=$stage/app
mkdir -- "$app"
tar --no-same-owner --no-same-permissions -xzf "$bundle" -C "$app"
rm -- "$bundle"

(
    cd -- "$app"
    if ! command -v node >/dev/null || ! command -v npm >/dev/null; then
        nvm_dir=${NVM_DIR:-${XDG_CONFIG_HOME:+$XDG_CONFIG_HOME/nvm}}
        nvm_dir=${nvm_dir:-$HOME/.nvm}
        if [[ -r "$nvm_dir/nvm.sh" ]]; then
            set +u
            source "$nvm_dir/nvm.sh" --no-use
            nvm use --silent default
            set -u
        fi
    fi
    if ! command -v node >/dev/null || ! command -v npm >/dev/null; then
        printf 'Node et npm doivent être disponibles dans le profil SSH ou via nvm.\n' >&2
        exit 1
    fi
    npm ci --omit=dev
    rm -- package-lock.json .npmrc
)

# Le fichier de verrou reste en place pour les prochains déploiements.
exec 9>> "${parent%/}/.$name.deploy.lock"
flock -x 9

if [[ -L "$dest" || ( -e "$dest" && ! -d "$dest" ) ]]; then
    printf 'Destination invalide : %s\n' "$dest" >&2
    exit 1
fi

if [[ ! -d "$dest" ]]; then
    mv -T --no-copy -- "$app" "$dest"
elif [[ $(LC_ALL=C mv --help) == *--exchange* ]]; then
    # Vérifier la prise en charge de l’échange sur le même système de fichiers.
    mkdir -- "$stage/probe-a" "$stage/probe-b"
    mv -T --exchange --no-copy -- "$stage/probe-a" "$stage/probe-b"
    rmdir -- "$stage/probe-a" "$stage/probe-b"

    # Garder le dossier même si la session s’interrompt pendant l’échange.
    keep_stage=1
    printf 'Chemin de la sauvegarde après échange : %s\n' "$app"
    mv -T --exchange --no-copy -- "$app" "$dest"
else
    # Le trap de sortie restaure la sauvegarde si la destination est encore libre.
    rollback_from=$stage/previous
    printf 'Chemin de la sauvegarde avant remplacement : %s\n' "$rollback_from"
    mv -T --no-copy -- "$dest" "$rollback_from"
    mv -T --no-copy -- "$app" "$dest"
    keep_stage=1
    rollback_from=
fi

printf 'Commit %s installé dans %s\n' "$commit" "$dest"
