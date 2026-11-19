CREATE TABLE public.portfolio (
  id text PRIMARY KEY DEFAULT 'main',
  games jsonb,
  baseline_visits bigint NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.portfolio TO anon, authenticated;
GRANT ALL ON public.portfolio TO service_role;
ALTER TABLE public.portfolio ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone can view the portfolio" ON public.portfolio FOR SELECT TO anon, authenticated USING (true);

CREATE TABLE public.owner_secret (
  id text PRIMARY KEY DEFAULT 'main',
  salt text NOT NULL,
  hash text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.owner_secret TO service_role;
ALTER TABLE public.owner_secret ENABLE ROW LEVEL SECURITY;

INSERT INTO public.portfolio (id, games, baseline_visits) VALUES ('main', NULL, 0);
INSERT INTO public.owner_secret (id, salt, hash) VALUES ('main', '3b3f64d15275a026e16a538d86892c90', 'fac397556988c063971e3fd3bba6d7ef02e66f61bedffa02cd7aec61a2e97d91');