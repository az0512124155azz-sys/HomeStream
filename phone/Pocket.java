package local.home.pocket;
import android.app.*;
import android.content.*;
import android.content.res.AssetFileDescriptor;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import android.os.*;
import android.widget.*;
import android.view.*;
import java.io.*;
import java.net.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.regex.*;
import org.json.*;
public class Pocket extends Activity{
 static final String HOST="127.0.0.1:17429";
 static volatile String status="כבוי";
 static SharedPreferences prefs(Context c){return c.getSharedPreferences("files",0);}
 static String label(Context c,String id){return c.getSharedPreferences("labels",0).getString(id,id);}
 static synchronized String prefix(Context c){
 SharedPreferences p=c.getSharedPreferences("config",0);String k=p.getString("key",null);
 if(k==null){k=UUID.randomUUID().toString();p.edit().putString("key",k).commit();}
 return "/"+k+"/";}
 LinearLayout box;TextView msg;
 void text(String t){TextView v=new TextView(this);v.setTextSize(17);v.setText(t);v.setPadding(8,22,8,22);box.addView(v);}
 void button(String t,View.OnClickListener l){Button b=new Button(this);b.setText(t);b.setOnClickListener(l);box.addView(b);}
 void start(){startForegroundService(new Intent(this,Host.class));msg.postDelayed(()->msg.setText(status),700);}
 public void onCreate(Bundle b){super.onCreate(b);
 ScrollView sc=new ScrollView(this);box=new LinearLayout(this);box.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);box.setOrientation(1);box.setPadding(42,110,42,80);box.setBackgroundColor(0xff0e1926);sc.addView(box);setContentView(sc);
 text("Home Pocket   ▶\nהספרייה המקומית שלי");
 msg=new TextView(this);msg.setTextColor(0xff61efd0);msg.setText(status);box.addView(msg);
 text("בחר קובצי HomeStream מתוך ההורדות בלי לשנות את שמם. לאחר מכן התקן את התוסף פעם אחת ב־Stremio כשיש חיבור לרשת.");
 button("בחירת סרטים ופרקים",v->startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE,true).addFlags(65),1));
 button("הפעלת הספרייה בטלפון",v->start());
 String link=HOST+prefix(this)+"manifest.json";
 button("התקנה ב־Stremio",v->{start();msg.postDelayed(()->{try{startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse("stremio://"+link)));}catch(Exception e){toast("העתק את הקישור והוסף ידנית");}},750);});
 button("העתקת כתובת התוסף",v->{getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("Home Pocket","http://"+link));toast("הועתק");});
 button("עצירת השירות",v->{stopService(new Intent(this,Host.class));msg.setText("כבוי");});
 text("קבצים שנבחרו · לחיצה לניגון ישיר גם בלי Stremio");
 for(Map.Entry<String,?> e:prefs(this).getAll().entrySet()){
 Uri u=Uri.parse((String)e.getValue());button(label(this,e.getKey()),v->{try{startActivity(new Intent(Intent.ACTION_VIEW).setDataAndType(u,"video/*").addFlags(1));}catch(Exception ex){toast("פתח בנגן וידאו מההורדות");}});}
 button("הסרה מהספרייה ללא מחיקת הקבצים",v->{for(Object x:prefs(this).getAll().values())try{getContentResolver().releasePersistableUriPermission(Uri.parse((String)x),1);}catch(Exception ignored){} getSharedPreferences("labels",0).edit().clear().apply();prefs(this).edit().clear().apply();recreate();});
 if(Build.VERSION.SDK_INT>=33&&b==null&&checkSelfPermission("android.permission.POST_NOTIFICATIONS")!=0)requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"},5);
 }
 void toast(String s){Toast.makeText(this,s,Toast.LENGTH_LONG).show();}
 protected void onActivityResult(int code,int result,Intent data){super.onActivityResult(code,result,data);if(code!=1||result!=-1||data==null)return;
 ClipData list=data.getClipData();int count=0;
 for(int i=0;i<(list==null?1:list.getItemCount());i++){
 Uri u=list==null?data.getData():list.getItemAt(i).getUri();
 try(Cursor c=getContentResolver().query(u,new String[]{OpenableColumns.DISPLAY_NAME},null,null,null)){
 if(!c.moveToFirst())continue;
 Matcher m=Pattern.compile("HomeStream-(tt[0-9]{5,12}(?:_[0-9]{1,3}_[0-9]{1,4})?)(?: - [a-zA-Z0-9 א-ת-]+)?(?: [(][0-9]+[)])?[.](mp4|mkv|webm|mov|avi|m4v)",2).matcher(c.getString(0));
 if(!m.matches())continue;
 getContentResolver().takePersistableUriPermission(u,1);
 String id=m.group(1).replace('_',':');String old=prefs(this).getString(id,null);
 getSharedPreferences("labels",0).edit().putString(id,c.getString(0).replaceFirst("^HomeStream-","").replaceFirst("[.][a-zA-Z0-9]+$","")).apply();prefs(this).edit().putString(id,u.toString()).apply();count++;
 if(old!=null&&!old.equals(u.toString()))getContentResolver().releasePersistableUriPermission(Uri.parse(old),1);
 }catch(Exception ignored){}}
 toast("קבצים שנוספו: "+count);if(count>0){start();recreate();}}
 protected void onResume(){super.onResume();msg.postDelayed(()->msg.setText(status),850);}
 public static class Host extends Service{
 volatile ServerSocket socket;Set<Socket> clients=Collections.synchronizedSet(new HashSet<Socket>());
 ExecutorService workers=Executors.newFixedThreadPool(6);
 public IBinder onBind(Intent i){return null;}
 public void onCreate(){super.onCreate();
 getSystemService(NotificationManager.class).createNotificationChannel(new NotificationChannel("play","Home Pocket",2));
 startForeground(1,new Notification.Builder(this,"play").setSmallIcon(android.R.drawable.ic_media_play).setContentTitle("Home Pocket").setContentText("הספרייה פעילה בטלפון").setContentIntent(PendingIntent.getActivity(this,0,new Intent(this,Pocket.class),PendingIntent.FLAG_IMMUTABLE)).build());
 new Thread(()->{try(ServerSocket ss=new ServerSocket(17429,10,InetAddress.getByName("127.0.0.1"))){
 socket=ss;if(workers.isShutdown())return;status="פעיל בטלפון בלבד";
 while(!ss.isClosed()){Socket s=ss.accept();if(clients.size()>=12){s.close();continue;}clients.add(s);workers.execute(()->{try(Socket conn=s){serve(conn);}catch(Exception ignored){}finally{clients.remove(s);}});}
 }catch(Exception e){if(!workers.isShutdown()){status="לא ניתן לפתוח את השירות";stopSelf();}}}).start();}
 public void onDestroy(){workers.shutdownNow();try{if(socket!=null)socket.close();}catch(Exception ignored){}synchronized(clients){for(Socket s:clients)try{s.close();}catch(Exception ignored){}}if(status.startsWith("פעיל"))status="כבוי";super.onDestroy();}
 void headers(OutputStream o,int code,long size,String mime,String extra)throws Exception{
 o.write(("HTTP/1.1 "+code+" "+(code==200?"OK":code==206?"Partial Content":"Error")+"\r\nConnection: close\r\nCache-Control: no-store\r\nAccess-Control-Allow-Origin: *\r\nAccess-Control-Allow-Headers: Range, Content-Type\r\nAccess-Control-Allow-Methods: GET,HEAD,OPTIONS\r\nContent-Type: "+mime+"\r\nContent-Length: "+size+"\r\n"+extra+"\r\n").getBytes("US-ASCII"));}
 JSONObject meta(String id)throws Exception{return new JSONObject().put("id","pocket-"+id.replace(':','_')).put("type","movie").put("name",label(this,id).replaceFirst(":(\\d+):(\\d+)"," · S$1 E$2"));}
 void serve(Socket s)throws Exception{
 s.setSoTimeout(6000);OutputStream out=s.getOutputStream();BufferedReader in=new BufferedReader(new InputStreamReader(s.getInputStream(),"US-ASCII"));
 String[] line=in.readLine().split(" ");String range=null,host="";
 for(int i=0;i<64;i++){String h=in.readLine();if(h==null||h.isEmpty())break;int p=h.indexOf(':');if(p<0)return;String k=h.substring(0,p);if(k.equalsIgnoreCase("Range"))range=h.substring(p+1).trim();if(k.equalsIgnoreCase("Host"))host=h.substring(p+1).trim();}
 String base=prefix(this);if(!host.equals(HOST)||!line[1].startsWith(base)){headers(out,404,0,"text/plain","");return;}
 if(line[0].equals("OPTIONS")){headers(out,200,0,"text/plain","");return;}
 boolean head=line[0].equals("HEAD");if(!head&&!line[0].equals("GET"))return;
 String path=Uri.decode(line[1].substring(base.length()).split("[?]")[0]);SharedPreferences files=prefs(this);
 JSONObject json=new JSONObject();
 if(path.equals("manifest.json"))json=new JSONObject("{\"id\":\"local.home.pocket\",\"version\":\"1.0.0\",\"name\":\"Home Pocket\",\"types\":[\"movie\",\"series\"],\"resources\":[\"catalog\",{\"name\":\"meta\",\"types\":[\"movie\"],\"idPrefixes\":[\"pocket-\"]},\"stream\"],\"catalogs\":[{\"id\":\"phone\",\"name\":\"Home Pocket\",\"type\":\"movie\"}]}");
 else if(path.equals("catalog/movie/phone.json")){JSONArray arr=new JSONArray();for(String id:files.getAll().keySet())arr.put(meta(id));json.put("metas",arr);}
 else{
 String id=path.substring(path.lastIndexOf('/')+1).replaceFirst("[.]json$","").replaceFirst("^pocket-","").replace('_',':');
 String src=files.getString(id,null);
 if(path.startsWith("stream/")||path.startsWith("meta/")){
 JSONArray arr=new JSONArray();if(src!=null)arr.put(new JSONObject().put("name","Home Pocket").put("title","On this phone").put("url","http://"+HOST+base+"video/"+id.replace(':','_')));
 if(path.startsWith("meta/")&&src!=null)json.put("meta",meta(id).put("streams",arr));else json.put("streams",arr);
 }else if(src!=null&&path.startsWith("video/")){
 Uri u=Uri.parse(src);try(AssetFileDescriptor afd=getContentResolver().openAssetFileDescriptor(u,"r");FileInputStream f=afd.createInputStream()){
 long size=afd.getLength(),a=0,b=size-1;if(size<=0){headers(out,503,0,"text/plain","");return;}
 if(range!=null){Matcher m=Pattern.compile("bytes=([0-9]*)-([0-9]*)").matcher(range);
 if(!m.matches()||range.equals("bytes=-"))a=size;
 else if(m.group(1).isEmpty())a=Math.max(0,size-Long.parseLong(m.group(2)));
 else{a=Long.parseLong(m.group(1));if(!m.group(2).isEmpty())b=Math.min(b,Long.parseLong(m.group(2)));}
 if(a>b){headers(out,416,0,"text/plain","Content-Range: bytes */"+size+"\r\n");return;}}
 String mime=getContentResolver().getType(u);if(mime==null||!mime.matches("video/[a-zA-Z0-9.+-]+"))mime="application/octet-stream";
 long left=b-a+1;f.getChannel().position(afd.getStartOffset()+a);
 headers(out,range==null?200:206,left,mime,"Accept-Ranges: bytes\r\n"+(range==null?"":"Content-Range: bytes "+a+"-"+b+"/"+size+"\r\n"));
 if(!head){byte[] buf=new byte[65536];while(left>0){int n=f.read(buf,0,(int)Math.min(buf.length,left));if(n<0)break;out.write(buf,0,n);left-=n;}}return;}
 }else{headers(out,404,0,"text/plain","");return;}}
 byte[] body=json.toString().getBytes("UTF-8");headers(out,200,body.length,"application/json","");if(!head)out.write(body);
 }
 }
}
