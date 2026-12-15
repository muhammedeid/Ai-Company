BEGIN TRANSACTION;
INSERT dbo.Notification VALUES (1,1);
BEGIN TRY
  INSERT dbo.Notification VALUES (1,1);
  THROW 51010,'Expected constraint failure',1;
END TRY
BEGIN CATCH
  IF ERROR_NUMBER() <> 2627 THROW;
  PRINT 'PASS constraint 1';
END CATCH;
BEGIN TRY
  INSERT dbo.RoleMapping VALUES (1,5);
  THROW 51010,'Expected constraint failure',1;
END TRY
BEGIN CATCH
  IF ERROR_NUMBER() <> 547 THROW;
  PRINT 'PASS constraint 2';
END CATCH;
BEGIN TRY
  INSERT dbo.Notification VALUES (-1,1);
  THROW 51010,'Expected constraint failure',1;
END TRY
BEGIN CATCH
  IF ERROR_NUMBER() <> 547 THROW;
  PRINT 'PASS constraint 3';
END CATCH;
BEGIN TRY
  INSERT dbo.RoleMapping VALUES (-1,1);
  THROW 51010,'Expected constraint failure',1;
END TRY
BEGIN CATCH
  IF ERROR_NUMBER() <> 547 THROW;
  PRINT 'PASS constraint 4';
END CATCH;
ROLLBACK TRANSACTION;
