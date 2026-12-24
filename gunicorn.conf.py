# Lu automatiquement par `gunicorn app:app`. Le port vient de la variable PORT.
# Un seul worker : la limite de débit est gardée en mémoire.
workers = 1
threads = 8
timeout = 60
