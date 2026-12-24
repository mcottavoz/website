// Les pages de la première version mènent à leur nouvelle adresse, sans perdre la fin du lien.
location.replace(location.pathname.replace(/\.html$/, "") + location.search + location.hash);
