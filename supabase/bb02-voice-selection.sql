alter table public.bb02_voice_trials add column selected_option smallint check (selected_option is null or selected_option between 1 and 3 and (previews->(selected_option-1)->>'id') is not null);
notify pgrst,'reload schema';
