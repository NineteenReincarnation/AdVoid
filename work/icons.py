from PIL import Image,ImageDraw
for size in (16,32,48,128):
 im=Image.new('RGBA',(512,512))
 d=ImageDraw.Draw(im)
 d.rounded_rectangle((0,0,511,511),radius=102,fill='#101313')
 d.ellipse((74,74,438,438),fill='#b4e3e5')
 d.ellipse((148,148,364,364),fill='#101313')
 d.line((45,467,467,45),fill='#101313',width=71)
 d.line((78,434,434,78),fill='#b4e3e5',width=28)
 im.resize((size,size),Image.Resampling.LANCZOS).save('extension/'+str(size)+'.png')
