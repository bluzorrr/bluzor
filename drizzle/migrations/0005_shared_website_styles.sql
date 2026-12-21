ALTER TABLE public.portfolio ADD COLUMN website_style text NOT NULL DEFAULT 'normal' CHECK (website_style IN ('normal','christmas','halloween','epic'));
CREATE OR REPLACE FUNCTION public.set_website_style(p_passcode text, p_style text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF NOT public.owner_passcode_ok(p_passcode) THEN RETURN false; END IF;
 IF p_style IS NULL OR p_style NOT IN ('normal','christmas','halloween','epic') THEN RETURN false; END IF;
 UPDATE public.portfolio SET website_style=p_style, updated_at=now() WHERE id='main';
 RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION public.set_website_style(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_website_style(text,text) TO anon, authenticated, service_role;