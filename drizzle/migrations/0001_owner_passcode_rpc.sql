CREATE OR REPLACE FUNCTION public.owner_passcode_ok(p_passcode text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_salt text;
  v_hash text;
  v_ok boolean := false;
BEGIN
  IF p_passcode IS NOT NULL AND length(p_passcode) BETWEEN 1 AND 200 THEN
    SELECT salt, hash INTO v_salt, v_hash FROM public.owner_secret WHERE id = 'main';
    v_ok := v_hash IS NOT NULL
      AND encode(extensions.digest(v_salt || p_passcode, 'sha256'), 'hex') = v_hash;
  END IF;
  IF NOT v_ok THEN
    PERFORM pg_sleep(0.6);
  END IF;
  RETURN v_ok;
END;
$$;
REVOKE ALL ON FUNCTION public.owner_passcode_ok(text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.verify_owner_passcode(p_passcode text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN public.owner_passcode_ok(p_passcode);
END;
$$;

CREATE OR REPLACE FUNCTION public.save_portfolio(
  p_passcode text,
  p_games jsonb DEFAULT NULL,
  p_baseline_visits numeric DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now timestamptz := now();
BEGIN
  IF NOT public.owner_passcode_ok(p_passcode) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'unauthorized', 'updatedAt', NULL);
  END IF;
  IF p_games IS NOT NULL AND (
    jsonb_typeof(p_games) <> 'array'
    OR jsonb_array_length(p_games) > 200
    OR length(p_games::text) >= 1000000
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'save_failed', 'updatedAt', NULL);
  END IF;
  IF p_baseline_visits IS NOT NULL AND (p_baseline_visits < 0 OR p_baseline_visits > 1e13) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'save_failed', 'updatedAt', NULL);
  END IF;
  UPDATE public.portfolio
  SET games = COALESCE(p_games, games),
      baseline_visits = COALESCE(round(p_baseline_visits)::bigint, baseline_visits),
      updated_at = v_now
  WHERE id = 'main';
  RETURN jsonb_build_object('ok', true, 'error', NULL, 'updatedAt', v_now);
END;
$$;

CREATE OR REPLACE FUNCTION public.change_owner_passcode(p_passcode text, p_next text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_next text := btrim(coalesce(p_next, ''));
  v_salt text;
BEGIN
  IF NOT public.owner_passcode_ok(p_passcode) THEN
    RETURN false;
  END IF;
  IF length(v_next) < 4 OR length(v_next) > 200 THEN
    RETURN false;
  END IF;
  v_salt := encode(extensions.gen_random_bytes(16), 'hex');
  UPDATE public.owner_secret
  SET salt = v_salt,
      hash = encode(extensions.digest(v_salt || v_next, 'sha256'), 'hex'),
      updated_at = now()
  WHERE id = 'main';
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.verify_owner_passcode(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.save_portfolio(text, jsonb, numeric) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.change_owner_passcode(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_owner_passcode(text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.save_portfolio(text, jsonb, numeric) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.change_owner_passcode(text, text) TO anon, authenticated, service_role;