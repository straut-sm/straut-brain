-- Link de gravação: o dia de produção pode ser aberto sem login por quem tem o link
-- (social media que grava). O código é aleatório; apagar o código desativa o link.
alter table public.events add column if not exists share_token text unique;
