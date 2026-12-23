ALTER TABLE public.portfolio ADD COLUMN theme_settings jsonb NOT NULL DEFAULT '{"themes":{},"page":{}}'::jsonb;
CREATE OR REPLACE FUNCTION public.save_theme_settings(p_passcode text, p_settings jsonb) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t record; f record; active text; base text;
BEGIN
 IF NOT public.owner_passcode_ok(p_passcode) THEN RETURN false; END IF;
 IF p_settings IS NULL OR jsonb_typeof(p_settings) <> 'object' OR length(p_settings::text)>150000 OR jsonb_typeof(p_settings->'themes') IS DISTINCT FROM 'object' OR jsonb_typeof(p_settings->'page') IS DISTINCT FROM 'object' THEN RETURN false; END IF;
 IF (SELECT count(*) FROM jsonb_object_keys(p_settings->'themes'))>40 OR (SELECT count(*) FROM jsonb_object_keys(p_settings->'page'))>500 THEN RETURN false; END IF;
 FOR t IN SELECT key,value FROM jsonb_each(p_settings->'themes') LOOP
  IF t.key !~ '^[a-z][a-z0-9_-]{0,63}$' OR jsonb_typeof(t.value)<>'object' OR t.value->>'base' IS NULL OR t.value->>'base' NOT IN ('normal','christmas','halloween','epic') THEN RETURN false; END IF;
  FOR f IN SELECT key,value FROM jsonb_each(t.value) LOOP
   IF f.key NOT IN ('name','base','stamp','accent','bright','background','surface','gradientStart','gradientEnd','music','image','symbols','particles','decorations','effect') THEN RETURN false; END IF;
   IF f.key IN ('particles') THEN
    IF jsonb_typeof(f.value)<>'number' OR (f.value::text)::numeric NOT BETWEEN 0 AND 60 THEN RETURN false; END IF;
   ELSIF f.key='decorations' THEN
    IF jsonb_typeof(f.value)<>'boolean' THEN RETURN false; END IF;
   ELSE
    IF jsonb_typeof(f.value)<>'string' OR length(f.value#>>'{}')>2000 THEN RETURN false; END IF;
    IF f.key IN ('accent','bright','background','surface','gradientStart','gradientEnd') AND (f.value#>>'{}') !~ '^#[0-9a-fA-F]{6}$' THEN RETURN false; END IF;
    IF f.key IN ('music','image') AND (f.value#>>'{}')<>'' AND (f.value#>>'{}') !~ '^https://' THEN RETURN false; END IF;
    IF f.key='effect' AND (f.value#>>'{}') NOT IN ('default','none','winter','haunted','epic') THEN RETURN false; END IF;
   END IF;
  END LOOP;
 END LOOP;
 FOR f IN SELECT key,value FROM jsonb_each(p_settings->'page') LOOP
  IF f.key !~ '^(text|image)-[0-9]+$' OR jsonb_typeof(f.value)<>'string' OR length(f.value#>>'{}')>4000 THEN RETURN false; END IF;
  IF f.key LIKE 'image-%' AND (f.value#>>'{}') !~ '^https://' THEN RETURN false; END IF;
 END LOOP;
 active:=COALESCE(p_settings->>'activeTheme','normal');
 IF active IN ('normal','christmas','halloween','epic') THEN base:=active;
 ELSE base:=p_settings->'themes'->active->>'base'; END IF;
 IF base IS NULL OR base NOT IN ('normal','christmas','halloween','epic') THEN RETURN false; END IF;
 UPDATE public.portfolio SET theme_settings=p_settings,website_style=base,updated_at=now() WHERE id='main';
 RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION public.save_theme_settings(text,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.save_theme_settings(text,jsonb) TO anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.set_website_style(p_passcode text, p_style text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT public.owner_passcode_ok(p_passcode) THEN RETURN false; END IF;
 IF p_style IS NULL OR p_style NOT IN ('normal','christmas','halloween','epic') THEN RETURN false; END IF;
 UPDATE public.portfolio SET website_style=p_style,theme_settings=jsonb_set(theme_settings,'{activeTheme}',to_jsonb(p_style)),updated_at=now() WHERE id='main';
 RETURN FOUND;
END;
$$;