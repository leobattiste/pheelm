import Link from 'next/link';
import CommunityTile from '@/components/CommunityTile';
import Paged from '@/components/Paged';
import DirectorCard from '@/components/DirectorCard';
import ProfileAbout from '@/components/ProfileAbout';
import Icon from '@/components/Icon';
import {getProfileCollections,getProfileCollaborations,getProfileDirectorCards,getProfileFilmCards} from '@/lib/profile-data';
import type {SupabaseClient} from '@supabase/supabase-js';
import type {Member} from '@/lib/community';
import {getProfileActivity} from '@/lib/profile-activity';

type ProfileProps={member:Member;own:boolean;db:SupabaseClient|null};

function Unavailable({section}:{section:string}) {
 return <p className="notice" role="status">{section} couldn’t load right now. Refresh the page to try again.</p>;
}

// Each panel loads its data inside try/catch, then renders outside it: a failed load shows a notice,
// and the rendering itself stays out of the catch (React would not catch render errors there anyway).

export async function ProfileWatchlists({member,own}:ProfileProps) {
 let loaded:Awaited<ReturnType<typeof loadWatchlists>>;
 try{loaded=await loadWatchlists(member.id);}
 catch(error){console.error('Profile watchlists failed to load.',error instanceof Error?error.message:'Unknown error');return <Unavailable section="Watchlists"/>;}
 const [collections,collaborating]=loaded;
 return <>
  {collections.length?<Paged className="collection-list">{collections.map(c=><CommunityTile key={c.tile.id} c={c.tile} filmCount={c.count}/>)}</Paged>:<div className="empty-state"><Icon name="stack" className="empty-icon"/><p>Nothing here yet.</p>{own&&<><p className="muted">Make one of your watchlists public from your Watchlist and it shows up here.</p><Link className="button ghost small" href="/me">Go to your Watchlist</Link></>}</div>}
  {collaborating.length>0&&<section className="film-section member-collections" aria-labelledby="member-collab-h"><h2 id="member-collab-h">Co-curating</h2><ul className="collection-list">{collaborating.map(c=><CommunityTile key={c.tile.id} c={c.tile} filmCount={c.count}/>)}</ul></section>}
 </>;
}
const loadWatchlists=(id:string)=>Promise.all([getProfileCollections(id),getProfileCollaborations(id)]);

type FollowingLoad={kind:'unavailable'}|{kind:'private'}|{kind:'ok';following:Awaited<ReturnType<typeof getProfileDirectorCards>>};
async function loadFollowing({member,own,db}:ProfileProps):Promise<FollowingLoad> {
 try{
  if(!db)return {kind:'unavailable'};
  if(!own){const {data,error}=await db.rpc('shows_following',{uid:member.id});if(error)return {kind:'unavailable'};if(!data)return {kind:'private'};}
  const {data,error}=await db.from('follows').select('person_id').eq('user_id',member.id).order('created_at',{ascending:false});
  if(error)return {kind:'unavailable'};
  return {kind:'ok',following:await getProfileDirectorCards((data??[]).map(row=>row.person_id))};
 }catch(error){console.error('Profile following failed to load.',error instanceof Error?error.message:'Unknown error');return {kind:'unavailable'};}
}

export async function ProfileFollowing(props:ProfileProps) {
 const {own}=props;
 const loaded=await loadFollowing(props);
 if(loaded.kind==='unavailable')return <Unavailable section="Following"/>;
 if(loaded.kind==='private')return <p className="muted">Following is private.</p>;
 const {following}=loaded;
 return following.length?<Paged className="director-grid">{following.map(d=><DirectorCard key={d.id} director={d}/>)}</Paged>:<div className="empty-state"><Icon name="userMultiple" className="empty-icon"/><p>Not following any directors yet.</p>{own&&<><p className="muted">Follow directors from their pages to hear when they have a new film.</p><Link className="button ghost small" href="/directors">Browse directors</Link></>}</div>;
}

type WatchedLoad={watched:Awaited<ReturnType<typeof getProfileFilmCards>>|null;hidden?:boolean};
async function loadWatched({member,own,db}:ProfileProps):Promise<WatchedLoad> {
 try{
  if(!db)return {watched:null};
  if(!own){const {data,error}=await db.rpc('shows_watched',{uid:member.id});if(error)return {watched:null};if(!data)return {watched:null,hidden:true};}
  const {data,error}=await db.from('watched').select('film_id').eq('user_id',member.id).order('watched_at',{ascending:false});
  if(error)return {watched:null};
  return {watched:await getProfileFilmCards((data??[]).map(row=>row.film_id))};
 }catch(error){console.error('Profile watched films failed to load.',error instanceof Error?error.message:'Unknown error');return {watched:null};}
}

export async function ProfileDetails(props:ProfileProps) {
 const {member,db}=props;
 // Activity loads alongside the watched films; if it fails the field is left out.
 const activity=getProfileActivity(db,member.id).catch(error=>{console.error('Profile activity failed to load.',error instanceof Error?error.message:'Unknown error');return null;});
 const {watched,hidden}=await loadWatched(props);
 return hidden?<ProfileAbout member={member} watched={null} watchedHidden activity={await activity}/>:<ProfileAbout member={member} watched={watched} activity={await activity}/>;
}

export async function ProfileBlockAction({member,viewerId,db}:{member:Member;viewerId:string;db:SupabaseClient|null}) {
 if(!db||viewerId===member.id)return null;
 const {data,error}=await db.from('blocks').select('blocked_id').eq('blocker_id',viewerId).eq('blocked_id',member.id).maybeSingle();
 if(error)return null;
 const BlockButton=(await import('@/components/BlockButton')).default;
 return <BlockButton memberId={member.id} handle={member.handle} blocked={!!data}/>;
}
