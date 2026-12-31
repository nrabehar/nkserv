/** Les seuls droits noyau qu'un conteneur garde ici : ceux de Docker, moins ceux que la plateforme retire toujours. */
export const APP_CAPABILITIES = ['CHOWN', 'DAC_OVERRIDE', 'FOWNER', 'FSETID', 'KILL', 'NET_BIND_SERVICE', 'SETGID', 'SETUID']
