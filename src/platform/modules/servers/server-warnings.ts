// Protections qui dépendent de la machine : ce qui manque, ce que ça permet, et la commande qui corrige.
export type ServerWarning = { title: string; risk: string; steps: { label: string; command: string }[] }

const DAEMON =
  '{"userns-remap":"default","storage-driver":"overlay2","features":{"containerd-snapshotter":false},"live-restore":true}'

export function serverWarnings(info: any): ServerWarning[] {
  if (!info.docker) return []
  return [
    !info.userns && {
      title: 'Administrateur du conteneur = administrateur du serveur',
      risk: 'Un utilisateur qui sort de son conteneur prend le contrôle de la machine.',
      steps: [
        {
          label: 'Sur le serveur, avant le premier déploiement (remplace daemon.json, masque les images existantes)',
          command: `echo '${DAEMON}' | sudo tee /etc/docker/daemon.json && sudo systemctl restart docker`,
        },
      ],
    },
    info.egress === false && {
      title: 'Réseau privé accessible aux applications',
      risk: 'Une application peut atteindre vos machines internes.',
      steps: [
        {
          label: 'Relancer le filtrage, puis lire la cause',
          command: 'sudo systemctl restart nkserv-agent && journalctl -u nkserv-agent -n 30',
        },
      ],
    },
    info.storage !== 'overlay2' && {
      title: 'Taille du disque non bloquée',
      risk: 'Un utilisateur peut remplir le disque et arrêter les services des autres.',
      steps: [
        { label: 'Formater une partition vide dédiée à Docker (efface la partition)', command: 'sudo mkfs.xfs /dev/sdX1' },
        {
          label: 'La monter avec les quotas, Docker arrêté',
          command:
            "sudo systemctl stop docker && echo '/dev/sdX1 /var/lib/docker xfs defaults,pquota 0 2' | sudo tee -a /etc/fstab && sudo mount /var/lib/docker && sudo systemctl start docker",
        },
      ],
    },
  ].filter((warning) => !!warning)
}
